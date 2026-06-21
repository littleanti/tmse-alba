import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { WelfareRuleRepository } from '../welfare/welfare-rule.repository';
import { calculatePayout } from './payout-calculator';
import { transition } from './payout-state-machine';
import { PayoutRepository, isUniqueViolation, type PayoutRow } from './payout.repository';
import {
  COMPLETION_PROOF_PORT,
  type CompletionProofPort,
} from './ports/completion-proof.port';
import { PAYOUT_QUEUE_PORT, type PayoutQueuePort } from './ports/payout-queue.port';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

/** auto-request 결과(컨트롤러가 201/200 분기). */
export interface AutoRequestResult {
  payout: PayoutRow;
  duplicated: boolean;
}

/** 큐 백오프 기준 지연(ms)과 최대 시도(코드 상수 아님; 환경 주입 가능). */
export interface PayoutQueueConfig {
  attempts: number;
  backoffMs: number;
}

@Injectable()
export class PayoutService {
  private readonly logger = new Logger(PayoutService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly payoutRepo: PayoutRepository,
    private readonly welfareRuleRepo: WelfareRuleRepository,
    @Inject(COMPLETION_PROOF_PORT) private readonly proofPort: CompletionProofPort,
    @Inject(PAYOUT_QUEUE_PORT) private readonly queue: PayoutQueuePort,
    @Inject('PAYOUT_QUEUE_CONFIG') private readonly queueCfg: PayoutQueueConfig,
  ) {}

  // ─────────────────────────── preview (GET /v3/payouts/preview) ───────────────────────────
  /**
   * 지급 미리보기 (03_IMPL §M6.3.1). 완료 증빙(verified) + 룰로 계산해 세전/세금/지원/부담/실지급 반환.
   * RBAC 소유 검증은 컨트롤러가 actor 를 넘겨 여기서 수행한다.
   */
  async preview(actor: AuthUser, applicationId: string) {
    const { app, job } = await this.loadAppJob(applicationId);
    this.assertOwnership(actor, app.seniorId, job.employerId);

    const proof = (await this.prisma.workCompletionProof.findUnique({
      where: { applicationId },
    })) as unknown as { status: string } | null;
    if (!proof || proof.status !== 'verified') {
      throw new ConflictException('completion proof not verified');
    }

    const year = new Date(job.workDate).getFullYear();
    const rules = await this.welfareRuleRepo.resolveRuleSet(year);
    if (!rules) throw new UnprocessableEntityException(`welfare rules not found for year ${year}`);

    const b = calculatePayout(Number(job.wagePerDay), rules);
    return {
      applicationId,
      year,
      ruleVersions: b.ruleVersions,
      gross: b.gross,
      taxable: b.taxable,
      tax: b.tax,
      supportAmount: b.supportAmount,
      employerAmount: b.employerAmount,
      net: b.net,
      notice: '이 금액은 예상값입니다. 복지 수급 자격을 판정하지 않습니다.',
    };
  }

  // ─────────────────── auto-request (POST /v3/payouts/auto-request, 멱등) ───────────────────
  /**
   * 근무 완료 기반 멱등 지급 요청 (03_IMPL §M6.5).
   * idempotency_key = applicationId:completionProofId. 동일 키 재요청 시 신규 생성 없이 기존 반환.
   * 흐름: verified 증빙 확인(없으면 409) → 멱등 조회 → 룰 resolve(없으면 422) → 계산 →
   *       wage upsert → payout create(pending) → requested 전이 → 큐 등록 → audit.
   */
  async autoRequest(applicationId: string, completionProofId: string): Promise<AutoRequestResult> {
    const proof = await this.proofPort.getVerified(applicationId, completionProofId);
    if (!proof) throw new ConflictException('completion proof not verified');

    const key = `${applicationId}:${completionProofId}`;

    const existing = await this.payoutRepo.findByIdemKey(key);
    if (existing) return { payout: existing, duplicated: true };

    const year = proof.workDate.getFullYear();
    const rules = await this.welfareRuleRepo.resolveRuleSet(year);
    if (!rules) throw new UnprocessableEntityException(`welfare rules not found for year ${year}`);

    const b = calculatePayout(proof.grossPerDay, rules);

    const wage = await this.payoutRepo.upsertWage({
      seniorId: proof.seniorId,
      jobId: proof.jobId,
      grossAmount: b.gross,
      taxableAmount: b.taxable,
      workDate: proof.workDate,
      year,
      ruleVersion: b.ruleVersions.daily_wage_withholding,
    });

    let payout: PayoutRow;
    try {
      payout = await this.payoutRepo.create({
        applicationId,
        seniorId: proof.seniorId,
        employerId: proof.employerId,
        wageRecordId: wage.id,
        gross: b.gross,
        tax: b.tax,
        supportAmount: b.supportAmount,
        employerAmount: b.employerAmount,
        net: b.net,
        idempotencyKey: key,
        ruleVersions: b.ruleVersions,
        workDate: proof.workDate,
      });
    } catch (err) {
      // 동시 요청 경합: UNIQUE 충돌이면 기존 레코드 반환(신규 생성 금지, T 멱등 경합).
      if (isUniqueViolation(err)) {
        const dup = await this.payoutRepo.findByIdemKey(key);
        if (dup) return { payout: dup, duplicated: true };
      }
      throw err;
    }

    // pending → requested 전이(상태 머신 검증).
    transition(payout, 'requested');
    payout.requestedAt = new Date();
    await this.payoutRepo.save(payout);

    await this.audit.record(
      'payout.requested',
      'Payout',
      payout.id,
      { idempotencyKey: key, net: payout.net, applicationId },
      null,
    );

    // 재시도 큐 등록(jobId=key 멱등). 인메모리 어댑터는 동기 드레인해 처리한다.
    await this.queue.add(
      { payoutId: payout.id },
      { jobId: key, attempts: this.queueCfg.attempts, backoffMs: this.queueCfg.backoffMs },
    );

    // 큐 처리 후 최신 상태를 다시 읽어 반환(paid/held 반영).
    const fresh = (await this.payoutRepo.findById(payout.id)) ?? payout;
    return { payout: fresh, duplicated: false };
  }

  // ─────────────────────────── wallet (GET /v3/me/wallet) ───────────────────────────
  /** 시니어 지급 및 누적 소득 (03_IMPL §M6.3.3). 본인만(컨트롤러 RBAC). */
  async wallet(seniorId: string, year: number) {
    const [payouts, cumulative] = await Promise.all([
      this.payoutRepo.listForSenior(seniorId),
      this.payoutRepo.cumulativeIncome(seniorId, year),
    ]);
    return {
      cumulativeIncome: {
        year: cumulative.year,
        grossSum: cumulative.grossSum,
        netSum: cumulative.netSum,
      },
      payouts: payouts.map((p) => ({
        payoutId: p.id,
        workDate: p.workDate ? p.workDate.toISOString().slice(0, 10) : null,
        net: p.net,
        status: p.status,
        paidAt: p.paidAt ? p.paidAt.toISOString() : undefined,
      })),
    };
  }

  // ─────────────────────────── helpers ───────────────────────────
  private assertOwnership(actor: AuthUser, seniorId: string, employerId: string): void {
    if (actor.role === 'agency_admin' || actor.role === 'system') return;
    if (actor.role === 'senior' && actor.id === seniorId) return;
    if (actor.role === 'employer' && actor.id === employerId) return;
    throw new ForbiddenException('not your application');
  }

  private async loadAppJob(applicationId: string) {
    const app = (await this.prisma.application.findUnique({
      where: { id: applicationId },
    })) as unknown as { id: string; jobId: string; seniorId: string } | null;
    if (!app) throw new NotFoundException('application not found');
    const job = (await this.prisma.job.findUnique({
      where: { id: app.jobId },
    })) as unknown as {
      id: string;
      employerId: string;
      wagePerDay: number;
      workDate: Date | string;
    } | null;
    if (!job) throw new NotFoundException('job not found');
    return { app, job };
  }
}
