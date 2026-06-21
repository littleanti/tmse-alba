import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AutomationFailureType } from './failure-classifier';

export type AutomationFailureStatus =
  | 'open'
  | 'retrying'
  | 'resolved'
  | 'held'
  | 'escalated';

export interface AutomationFailureRow {
  id: string;
  failureType: AutomationFailureType;
  entity: string;
  entityId: string;
  causeKey: string;
  detailHash: string | null;
  idempotencyKey: string | null;
  status: AutomationFailureStatus;
  retryCount: number;
  maxRetry: number;
  nextRetryAt: Date | null;
  policyReview: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UpsertInput {
  failureType: AutomationFailureType;
  entity: string;
  entityId: string;
  causeKey: string;
  detailHash?: string | null;
  idempotencyKey?: string | null;
  maxRetry?: number;
}

export interface CauseSummary {
  causeKey: string;
  count: number;
  policyReview: boolean;
}

/**
 * AutomationFailureRepository (03_IMPL §M9.5/§M9.7.3).
 *
 * DB(automation_failure) 가 우선이며, DB 없음/실패 시 인메모리 스토어로 폴백한다
 * (00_BUILD_CONTEXT §5: DB 없는 환경에서 결정적 동작·테스트 보장). 두 경로 모두 동일 의미.
 * 멱등키가 있으면 동일 키 재요청 시 기존 행을 반환(신규 생성 금지, T-4).
 */
@Injectable()
export class AutomationFailureRepository {
  private readonly logger = new Logger(AutomationFailureRepository.name);
  private readonly mem = new Map<string, AutomationFailureRow>();

  constructor(private readonly prisma: PrismaService) {}

  /** 멱등 upsert. 멱등키 충돌이면 기존 행 반환. DB 실패 시 메모리로 폴백. */
  async upsertByIdempotency(input: UpsertInput): Promise<AutomationFailureRow> {
    if (input.idempotencyKey) {
      const existing = await this.findByIdempotency(input.idempotencyKey);
      if (existing) return existing;
    }
    const row: AutomationFailureRow = {
      id: randomUUID(),
      failureType: input.failureType,
      entity: input.entity,
      entityId: input.entityId,
      causeKey: input.causeKey,
      detailHash: input.detailHash ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
      status: 'open',
      retryCount: 0,
      maxRetry: input.maxRetry ?? 5,
      nextRetryAt: null,
      policyReview: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    try {
      const created = (await this.prisma.automationFailure.create({
        data: {
          id: row.id,
          failureType: row.failureType,
          entity: row.entity,
          entityId: row.entityId,
          causeKey: row.causeKey,
          detailHash: row.detailHash ?? undefined,
          idempotencyKey: row.idempotencyKey ?? undefined,
          maxRetry: row.maxRetry,
        },
      })) as unknown as Record<string, unknown>;
      return this.fromDb(created);
    } catch (err) {
      this.logger.debug(
        `automation_failure DB create 실패(메모리 폴백): ${err instanceof Error ? err.message : String(err)}`,
      );
      this.mem.set(row.id, row);
      return row;
    }
  }

  async findById(id: string): Promise<AutomationFailureRow | null> {
    try {
      const r = (await this.prisma.automationFailure.findUnique({ where: { id } })) as unknown;
      if (r) return this.fromDb(r as Record<string, unknown>);
    } catch (err) {
      this.logger.debug(`automation_failure findById DB 실패(메모리): ${msg(err)}`);
    }
    return this.mem.get(id) ?? null;
  }

  async findByIdempotency(key: string): Promise<AutomationFailureRow | null> {
    try {
      const r = (await this.prisma.automationFailure.findUnique({
        where: { idempotencyKey: key },
      })) as unknown;
      if (r) return this.fromDb(r as Record<string, unknown>);
    } catch (err) {
      this.logger.debug(`automation_failure findByIdem DB 실패(메모리): ${msg(err)}`);
    }
    for (const row of this.mem.values()) {
      if (row.idempotencyKey === key) return row;
    }
    return null;
  }

  /** 상태/카운트 갱신. */
  async update(id: string, patch: Partial<AutomationFailureRow>): Promise<void> {
    try {
      await this.prisma.automationFailure.update({
        where: { id },
        data: {
          status: patch.status,
          retryCount: patch.retryCount,
          nextRetryAt: patch.nextRetryAt ?? undefined,
          policyReview: patch.policyReview,
        },
      });
    } catch (err) {
      this.logger.debug(`automation_failure update DB 실패(메모리): ${msg(err)}`);
    }
    const cur = this.mem.get(id);
    if (cur) this.mem.set(id, { ...cur, ...patch, updatedAt: new Date() });
  }

  /** window(현재는 전체) 내 동일 cause_key 의 미해결(open/retrying) 누적 수. */
  async countByCause(causeKey: string): Promise<number> {
    try {
      const n = await this.prisma.automationFailure.count({
        where: { causeKey, status: { in: ['open', 'retrying', 'escalated', 'held'] } },
      });
      if (typeof n === 'number') {
        // DB 경로에서도 메모리 폴백 행을 합산(혼합 환경 방지를 위해 둘 중 큰 값 사용).
        return Math.max(n, this.memCountByCause(causeKey));
      }
    } catch (err) {
      this.logger.debug(`automation_failure countByCause DB 실패(메모리): ${msg(err)}`);
    }
    return this.memCountByCause(causeKey);
  }

  /** 동일 cause_key 행 전체를 policy_review=true 로. */
  async flagPolicyReview(causeKey: string): Promise<void> {
    try {
      await this.prisma.automationFailure.updateMany({
        where: { causeKey },
        data: { policyReview: true },
      });
    } catch (err) {
      this.logger.debug(`automation_failure flagPolicyReview DB 실패(메모리): ${msg(err)}`);
    }
    for (const [id, row] of this.mem.entries()) {
      if (row.causeKey === causeKey) this.mem.set(id, { ...row, policyReview: true });
    }
  }

  /** §M9.4.2 집계: type/status 필터 + cause_key 별 요약. */
  async summaryByCause(
    failureType?: AutomationFailureType,
    status?: AutomationFailureStatus,
  ): Promise<{ summary: CauseSummary[]; totalOpen: number }> {
    const rows = await this.listAll(failureType, status);
    const byCause = new Map<string, CauseSummary>();
    let totalOpen = 0;
    for (const r of rows) {
      if (r.status === 'open') totalOpen += 1;
      const cur = byCause.get(r.causeKey) ?? {
        causeKey: r.causeKey,
        count: 0,
        policyReview: false,
      };
      cur.count += 1;
      cur.policyReview = cur.policyReview || r.policyReview;
      byCause.set(r.causeKey, cur);
    }
    return { summary: [...byCause.values()], totalOpen };
  }

  private async listAll(
    failureType?: AutomationFailureType,
    status?: AutomationFailureStatus,
  ): Promise<AutomationFailureRow[]> {
    try {
      const rows = (await this.prisma.automationFailure.findMany({
        where: { failureType, status },
      })) as unknown[];
      if (rows.length > 0) return rows.map((r) => this.fromDb(r as Record<string, unknown>));
    } catch (err) {
      this.logger.debug(`automation_failure listAll DB 실패(메모리): ${msg(err)}`);
    }
    return [...this.mem.values()].filter(
      (r) => (!failureType || r.failureType === failureType) && (!status || r.status === status),
    );
  }

  private memCountByCause(causeKey: string): number {
    let n = 0;
    for (const row of this.mem.values()) if (row.causeKey === causeKey) n += 1;
    return n;
  }

  private fromDb(r: Record<string, unknown>): AutomationFailureRow {
    const row: AutomationFailureRow = {
      id: String(r.id),
      failureType: r.failureType as AutomationFailureType,
      entity: String(r.entity),
      entityId: String(r.entityId),
      causeKey: String(r.causeKey),
      detailHash: (r.detailHash as string | null) ?? null,
      idempotencyKey: (r.idempotencyKey as string | null) ?? null,
      status: (r.status as AutomationFailureStatus) ?? 'open',
      retryCount: Number(r.retryCount ?? 0),
      maxRetry: Number(r.maxRetry ?? 5),
      nextRetryAt: (r.nextRetryAt as Date | null) ?? null,
      policyReview: Boolean(r.policyReview),
      createdAt: (r.createdAt as Date) ?? new Date(),
      updatedAt: (r.updatedAt as Date) ?? new Date(),
    };
    // DB 경로 행도 메모리에 반영해 count/summary 가 동일 트랜잭션 외에도 일관되게 한다.
    this.mem.set(row.id, row);
    return row;
  }
}

function msg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
