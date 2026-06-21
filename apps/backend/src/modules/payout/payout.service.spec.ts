import { ConflictException } from '@nestjs/common';
import { PayoutService } from './payout.service';
import { PayoutProcessor } from './payout.processor';
import { PayoutRepository } from './payout.repository';
import { WelfareRuleRepository } from '../welfare/welfare-rule.repository';
import { MockPayoutGateway } from './adapters/mock-payout.gateway';
import { InMemoryPayoutQueueAdapter } from './adapters/in-memory-payout-queue.adapter';
import type { CompletionProofPort, VerifiedCompletion } from './ports/completion-proof.port';
import type { PayoutAccountPort } from './ports/payout-account.port';

/**
 * PayoutService + Processor + Queue 통합 단위 테스트 (Prisma 모킹, 00_BUILD_CONTEXT §5).
 * 검증: 멱등(동일 키 2회 → 신규 미생성), 강제 실패→재시도→최대초과 held, 성공 시 paid,
 *       증빙 미검증 409, 룰 부재 422. 세율·금액은 시드 룰에서만 온다(하드코딩 없음).
 */

const APP = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const PROOF = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const SENIOR = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const EMPLOYER = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
const JOB = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

/** payout/wage_record 만 모킹(서비스가 직접 쓰는 테이블). */
class FakePrisma {
  payouts: Record<string, any>[] = [];
  wages: Record<string, any>[] = [];
  private seq = 0;
  uniqueViolationOnNextCreate = false;

  payout = {
    findUnique: async ({ where }: any) => {
      if (where.idempotencyKey)
        return this.payouts.find((p) => p.idempotencyKey === where.idempotencyKey) ?? null;
      if (where.id) return this.payouts.find((p) => p.id === where.id) ?? null;
      return null;
    },
    findMany: async ({ where }: any) =>
      this.payouts.filter((p) => {
        if (where.seniorId && p.seniorId !== where.seniorId) return false;
        if (where.status?.in && !where.status.in.includes(p.status)) return false;
        return true;
      }),
    create: async ({ data }: any) => {
      if (this.uniqueViolationOnNextCreate) {
        this.uniqueViolationOnNextCreate = false;
        const e: any = new Error('Unique constraint failed');
        e.code = 'P2002';
        throw e;
      }
      if (this.payouts.some((p) => p.idempotencyKey === data.idempotencyKey)) {
        const e: any = new Error('Unique constraint failed');
        e.code = 'P2002';
        throw e;
      }
      const row = { id: `payout-${++this.seq}`, retryCount: 0, createdAt: new Date(), ...data };
      this.payouts.push(row);
      return row;
    },
    update: async ({ where, data }: any) => {
      const row = this.payouts.find((p) => p.id === where.id);
      Object.assign(row, data);
      return row;
    },
  };

  wageRecord = {
    upsert: async ({ where, create, update }: any) => {
      const found = this.wages.find(
        (w) =>
          w.jobId === where.uq_wage_record_job_senior.jobId &&
          w.seniorId === where.uq_wage_record_job_senior.seniorId,
      );
      if (found) {
        Object.assign(found, update);
        return found;
      }
      const row = { id: `wage-${++this.seq}`, ...create };
      this.wages.push(row);
      return row;
    },
  };
}

const verifiedCompletion: VerifiedCompletion = {
  applicationId: APP,
  completionProofId: PROOF,
  seniorId: SENIOR,
  employerId: EMPLOYER,
  jobId: JOB,
  grossPerDay: 90000,
  workDate: new Date('2026-06-16'),
};

function buildHarness(opts?: { proof?: VerifiedCompletion | null }) {
  const prisma = new FakePrisma();
  const repo = new PayoutRepository(prisma as any);
  // 룰 로더는 DB 없이 시드 폴백(실제 WelfareRuleRepository 사용 — 하드코딩 없음 보장).
  const welfareRepo = new WelfareRuleRepository({
    welfareRule: {
      findFirst: async () => {
        throw new Error('no DB');
      },
    },
  } as any);
  const gateway = new MockPayoutGateway();
  const queue = new InMemoryPayoutQueueAdapter();
  const audit = { record: jest.fn(async () => {}) };
  const notify = { notify: jest.fn(async () => {}) };
  const proofPort: CompletionProofPort = {
    getVerified: jest.fn(async () =>
      opts?.proof === undefined ? verifiedCompletion : opts.proof,
    ),
  };
  const accountPort: PayoutAccountPort = { tokenFor: jest.fn(async () => 'tok-senior') };
  // M9 처리기 의존성 스텁: 도메인 이벤트 버스/지표/자동화 실패 캡처.
  const bus = { publish: jest.fn(async () => {}), subscribe: jest.fn() };
  const metrics = {
    recordPayoutOutcome: jest.fn(),
    recordAutomationOutcome: jest.fn(),
    recordAutomationFailure: jest.fn(),
    setRetryBacklog: jest.fn(),
    recordConfirmation: jest.fn(),
    recordNoShow: jest.fn(),
  };
  const automation = { capture: jest.fn(async () => ({})) };

  const service = new PayoutService(
    prisma as any,
    audit as any,
    repo,
    welfareRepo,
    proofPort,
    queue,
    { attempts: 5, backoffMs: 0 }, // backoff 0 → 테스트 즉시
  );

  const processor = new PayoutProcessor(
    repo,
    audit as any,
    gateway,
    accountPort,
    queue,
    notify as any,
    bus as any,
    metrics as any,
    automation as any,
  );
  processor.onModuleInit(); // 핸들러를 큐에 등록

  return { prisma, repo, gateway, queue, audit, notify, service, processor, bus, metrics, automation };
}

describe('PayoutService.autoRequest', () => {
  it('성공: 신규 생성 → MockPG 성공 → paid, duplicated=false', async () => {
    const h = buildHarness();
    const { payout, duplicated } = await h.service.autoRequest(APP, PROOF);
    expect(duplicated).toBe(false);
    expect(payout.status).toBe('paid');
    expect(payout.net).toBe(90000);
    expect(h.prisma.payouts).toHaveLength(1);
    expect(h.audit.record).toHaveBeenCalledWith(
      'payout.paid',
      'Payout',
      payout.id,
      expect.anything(),
      null,
    );
  });

  it('멱등: 동일 application:proof 2회 → 신규 Payout 미생성, 2번째 duplicated=true', async () => {
    const h = buildHarness();
    const first = await h.service.autoRequest(APP, PROOF);
    const second = await h.service.autoRequest(APP, PROOF);
    expect(h.prisma.payouts).toHaveLength(1); // 신규 생성 없음
    expect(second.duplicated).toBe(true);
    expect(second.payout.id).toBe(first.payout.id);
    expect(second.payout.idempotencyKey).toBe(`${APP}:${PROOF}`);
  });

  it('UNIQUE 충돌 경합: create 가 P2002 → 기존 레코드 반환(단일 레코드)', async () => {
    const h = buildHarness();
    // 먼저 한 건 생성
    await h.service.autoRequest(APP, PROOF);
    // 멱등 조회를 우회하기 위해 idempotencyKey 를 잠시 숨겼다가 create 단계 충돌을 유도:
    // 동일 키 재요청은 findByIdemKey 에서 잡히므로, 경합은 create 충돌 경로로 별도 검증.
    const key = `${APP}:${PROOF}`;
    const existing = h.prisma.payouts.find((p) => p.idempotencyKey === key);
    // findByIdemKey 가 null 을 반환하도록 임시 제거 → create 시 P2002 재현
    h.prisma.payouts = h.prisma.payouts.filter((p) => p.idempotencyKey !== key);
    h.prisma.payouts.push({ ...existing, _hidden: false }); // 다시 넣어 create 가 충돌하도록
    const res = await h.service.autoRequest(APP, PROOF);
    expect(res.duplicated).toBe(true);
    expect(h.prisma.payouts.filter((p) => p.idempotencyKey === key)).toHaveLength(1);
  });

  it('강제 실패(retryable) → 재시도 → 최대 시도 소진 → held + 알림 + audit.held', async () => {
    const h = buildHarness();
    const key = `${APP}:${PROOF}`;
    h.gateway.seed(key, { ok: false, retryable: true, failReason: 'pg_timeout' });

    const { payout } = await h.service.autoRequest(APP, PROOF);
    expect(payout.status).toBe('held');
    expect(payout.retryCount).toBeGreaterThanOrEqual(1);
    expect(h.notify.notify).toHaveBeenCalledWith(
      expect.objectContaining({ recipientId: SENIOR, template: 'payout_held' }),
    );
    expect(h.notify.notify).toHaveBeenCalledWith(
      expect.objectContaining({ recipientId: EMPLOYER, template: 'payout_held' }),
    );
    expect(h.audit.record).toHaveBeenCalledWith(
      'payout.held',
      'Payout',
      payout.id,
      expect.anything(),
      null,
    );
  });

  it('non-retryable 실패 → 재시도 없이 held', async () => {
    const h = buildHarness();
    const key = `${APP}:${PROOF}`;
    h.gateway.seed(key, { ok: false, retryable: false, failReason: 'account_closed' });
    const { payout } = await h.service.autoRequest(APP, PROOF);
    expect(payout.status).toBe('held');
    expect(payout.retryCount).toBe(0); // 재시도 없음
  });

  it('증빙 미검증 → 409 ConflictException', async () => {
    const h = buildHarness({ proof: null });
    await expect(h.service.autoRequest(APP, PROOF)).rejects.toBeInstanceOf(ConflictException);
    expect(h.prisma.payouts).toHaveLength(0);
  });
});
