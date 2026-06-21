import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { PayoutStatus } from './payout-state-machine';
import type { CumulativeIncome } from '../welfare/ports/income.port';

/** 지급 원장 도메인 뷰(Decimal → number 정규화). */
export interface PayoutRow {
  id: string;
  applicationId: string;
  seniorId: string;
  employerId: string;
  wageRecordId: string | null;
  gross: number;
  tax: number;
  supportAmount: number;
  employerAmount: number;
  net: number;
  status: PayoutStatus;
  idempotencyKey: string;
  retryCount: number;
  failReason: string | null;
  gatewayRef: string | null;
  ruleVersions: Record<string, number>;
  requestedAt: Date | null;
  paidAt: Date | null;
  workDate: Date | null;
  createdAt: Date;
}

export interface CreatePayoutInput {
  applicationId: string;
  seniorId: string;
  employerId: string;
  wageRecordId: string | null;
  gross: number;
  tax: number;
  supportAmount: number;
  employerAmount: number;
  net: number;
  idempotencyKey: string;
  ruleVersions: Record<string, number>;
  workDate: Date;
}

export interface UpsertWageInput {
  seniorId: string;
  jobId: string;
  grossAmount: number;
  taxableAmount: number;
  workDate: Date;
  year: number;
  ruleVersion: number;
}

function toNum(v: unknown): number {
  return typeof v === 'number' ? v : Number(v ?? 0);
}

function mapRow(r: Record<string, unknown>): PayoutRow {
  return {
    id: r.id as string,
    applicationId: r.applicationId as string,
    seniorId: r.seniorId as string,
    employerId: r.employerId as string,
    wageRecordId: (r.wageRecordId as string | null) ?? null,
    gross: toNum(r.gross),
    tax: toNum(r.tax),
    supportAmount: toNum(r.supportAmount),
    employerAmount: toNum(r.employerAmount),
    net: toNum(r.net),
    status: r.status as PayoutStatus,
    idempotencyKey: r.idempotencyKey as string,
    retryCount: toNum(r.retryCount),
    failReason: (r.failReason as string | null) ?? null,
    gatewayRef: (r.gatewayRef as string | null) ?? null,
    ruleVersions: (r.ruleVersions as Record<string, number>) ?? {},
    requestedAt: (r.requestedAt as Date | null) ?? null,
    paidAt: (r.paidAt as Date | null) ?? null,
    workDate: (r.workDate as Date | null) ?? null,
    createdAt: (r.createdAt as Date) ?? new Date(),
  };
}

/** Prisma 에러 중 UNIQUE 충돌(P2002) 식별. */
export function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: string }).code === 'P2002'
  );
}

/**
 * PayoutRepository (03_IMPL §M6.5) — Payout/WageRecord Prisma 접근 캡슐화.
 * 멱등키 조회·생성(UNIQUE 충돌 처리)·상태 저장·누적 소득 합산을 담당한다.
 * Decimal 컬럼은 number 로 정규화해 도메인 계층이 Prisma 타입에 의존하지 않게 한다.
 */
@Injectable()
export class PayoutRepository {
  private readonly logger = new Logger(PayoutRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async findByIdemKey(key: string): Promise<PayoutRow | null> {
    const row = (await this.prisma.payout.findUnique({
      where: { idempotencyKey: key },
    })) as Record<string, unknown> | null;
    return row ? mapRow(row) : null;
  }

  async findById(id: string): Promise<PayoutRow | null> {
    const row = (await this.prisma.payout.findUnique({ where: { id } })) as Record<
      string,
      unknown
    > | null;
    return row ? mapRow(row) : null;
  }

  async create(input: CreatePayoutInput): Promise<PayoutRow> {
    const row = (await this.prisma.payout.create({
      data: {
        applicationId: input.applicationId,
        seniorId: input.seniorId,
        employerId: input.employerId,
        wageRecordId: input.wageRecordId ?? undefined,
        gross: input.gross,
        tax: input.tax,
        supportAmount: input.supportAmount,
        employerAmount: input.employerAmount,
        net: input.net,
        status: 'pending',
        idempotencyKey: input.idempotencyKey,
        ruleVersions: input.ruleVersions,
        workDate: input.workDate,
      },
    })) as Record<string, unknown>;
    return mapRow(row);
  }

  /**
   * 상태/메타 갱신. status 머신 전이는 호출부(서비스/프로세서)에서 검증 후 넘긴다.
   */
  async save(p: PayoutRow): Promise<void> {
    await this.prisma.payout.update({
      where: { id: p.id },
      data: {
        status: p.status,
        retryCount: p.retryCount,
        failReason: p.failReason ?? undefined,
        gatewayRef: p.gatewayRef ?? undefined,
        requestedAt: p.requestedAt ?? undefined,
        paidAt: p.paidAt ?? undefined,
      },
    });
  }

  /** WageRecord upsert(동일 (job, senior) 1건 멱등). */
  async upsertWage(input: UpsertWageInput): Promise<{ id: string }> {
    const row = (await this.prisma.wageRecord.upsert({
      where: { uq_wage_record_job_senior: { jobId: input.jobId, seniorId: input.seniorId } },
      create: {
        seniorId: input.seniorId,
        jobId: input.jobId,
        grossAmount: input.grossAmount,
        taxableAmount: input.taxableAmount,
        workDate: input.workDate,
        year: input.year,
        ruleVersion: input.ruleVersion,
      },
      update: {
        grossAmount: input.grossAmount,
        taxableAmount: input.taxableAmount,
        ruleVersion: input.ruleVersion,
      },
    })) as Record<string, unknown>;
    return { id: row.id as string };
  }

  /** 시니어 wallet 표시용 지급 목록(최신 근무일 우선). */
  async listForSenior(seniorId: string): Promise<PayoutRow[]> {
    const rows = (await this.prisma.payout.findMany({
      where: { seniorId },
      orderBy: { createdAt: 'desc' },
    })) as Record<string, unknown>[];
    return rows.map(mapRow);
  }

  /**
   * 연도 누적 소득(세전 합/실지급 합). paid + requested + retrying 까지 합산
   * (held/failed 는 실패분이므로 제외). 복지 위험은 보수적으로 "예정 포함" 누적을 본다.
   */
  async cumulativeIncome(seniorId: string, year: number): Promise<CumulativeIncome> {
    const start = new Date(Date.UTC(year, 0, 1));
    const end = new Date(Date.UTC(year + 1, 0, 1));
    const rows = (await this.prisma.payout.findMany({
      where: {
        seniorId,
        status: { in: ['paid', 'requested', 'retrying'] },
        workDate: { gte: start, lt: end },
      },
    })) as Record<string, unknown>[];
    let grossSum = 0;
    let netSum = 0;
    for (const r of rows) {
      grossSum += toNum(r.gross);
      netSum += toNum(r.net);
    }
    return { year, grossSum, netSum };
  }
}
