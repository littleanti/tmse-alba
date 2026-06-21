import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { RiskSignalRow } from './entities/risk-signal.entity';
import type { RiskAutoAction, RiskSeverity, RiskSignalType } from './enums/trust.enums';

export interface CreateRiskSignalInput {
  userId: string;
  jobId: string | null;
  type: RiskSignalType;
  severity: RiskSeverity;
  reason: string;
  detailJson?: Record<string, unknown> | null;
  autoAction: RiskAutoAction;
  ruleVersion: string;
}

/**
 * RiskSignalRepository (03_IMPL §M7.4) — RiskSignal append-only 생성/조회/해소.
 * DB(risk_signal) 우선, 실패 시 프로세스 메모리 스토어 폴백(00_BUILD_CONTEXT §5).
 * 활성 신호(resolved_at IS NULL)는 하드필터/대시보드 read 모델의 단일 출처다.
 */
@Injectable()
export class RiskSignalRepository {
  private readonly logger = new Logger(RiskSignalRepository.name);
  private readonly mem: RiskSignalRow[] = [];

  constructor(private readonly prisma: PrismaService) {}

  /** 신호 1건 생성(append). 항상 메모리에 적재하고 DB 가능 시 함께 기록. */
  async create(input: CreateRiskSignalInput): Promise<RiskSignalRow> {
    const row: RiskSignalRow = {
      id: randomUUID(),
      userId: input.userId,
      jobId: input.jobId,
      type: input.type,
      severity: input.severity,
      reason: input.reason,
      detailJson: input.detailJson ?? null,
      autoAction: input.autoAction,
      ruleVersion: input.ruleVersion,
      resolvedAt: null,
      createdAt: new Date(),
    };
    this.mem.push(row);
    try {
      await this.prisma.riskSignal.create({
        data: {
          id: row.id,
          userId: row.userId,
          jobId: row.jobId,
          type: row.type,
          severity: row.severity,
          reason: row.reason,
          detailJson: (row.detailJson ?? undefined) as object | undefined,
          autoAction: row.autoAction,
          ruleVersion: row.ruleVersion,
        },
      });
    } catch (err) {
      this.logger.debug(
        `risk_signal DB 생성 실패(메모리 유지): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return row;
  }

  /** 사용자 활성(미해소) 신호 목록(최신순). DB 실패 시 메모리. */
  async findActiveByUser(userId: string): Promise<RiskSignalRow[]> {
    try {
      const rows = await this.prisma.riskSignal.findMany({
        where: { userId, resolvedAt: null },
        orderBy: { createdAt: 'desc' },
      });
      if (rows.length > 0) return rows.map(toRow);
    } catch (err) {
      this.logger.debug(
        `risk_signal DB 조회 실패(메모리 폴백): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return this.mem
      .filter((r) => r.userId === userId && r.resolvedAt == null)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /**
   * 하드필터용: 사용자에게 지정 type 의 활성 block 신호가 있는지.
   * jobId 가 주어지면 (해당 공고 신호 OR 공고 무관 신호)만 본다.
   */
  async hasActiveBlock(
    userId: string,
    jobId: string | null,
    types?: RiskSignalType[],
  ): Promise<boolean> {
    const active = await this.findActiveByUser(userId);
    return active.some(
      (r) =>
        r.severity === 'block' &&
        (!types || types.includes(r.type)) &&
        (jobId == null || r.jobId == null || r.jobId === jobId),
    );
  }

  /** auto_action 으로 활성 신호 보유 여부(예: require_confirm 플래그 노출용). */
  async findActiveByAction(
    userId: string,
    action: RiskAutoAction,
    jobId?: string | null,
  ): Promise<RiskSignalRow[]> {
    const active = await this.findActiveByUser(userId);
    return active.filter(
      (r) =>
        r.autoAction === action &&
        (jobId == null || r.jobId == null || r.jobId === jobId),
    );
  }
}

function toRow(r: {
  id: string;
  userId: string;
  jobId: string | null;
  type: string;
  severity: string;
  reason: string;
  detailJson: unknown;
  autoAction: string;
  ruleVersion: string;
  resolvedAt: Date | null;
  createdAt: Date;
}): RiskSignalRow {
  return {
    id: r.id,
    userId: r.userId,
    jobId: r.jobId,
    type: r.type as RiskSignalType,
    severity: r.severity as RiskSeverity,
    reason: r.reason,
    detailJson: (r.detailJson ?? null) as Record<string, unknown> | null,
    autoAction: r.autoAction as RiskAutoAction,
    ruleVersion: r.ruleVersion,
    resolvedAt: r.resolvedAt,
    createdAt: r.createdAt,
  };
}
