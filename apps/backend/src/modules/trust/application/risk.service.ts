import { Injectable, Logger } from '@nestjs/common';
import { RiskSignalRepository } from '../risk-signal.repository';
import { RiskActionService } from './risk-action.service';
import { RISK_RULE_VERSION, resolveRiskRule } from './risk-rules';
import type { RiskSignalRow } from '../entities/risk-signal.entity';
import type { RiskSignalType } from '../enums/trust.enums';

export interface RaiseRiskInput {
  userId: string;
  jobId?: string | null;
  /** 규칙 키(risk-rules.ts RISK_RULES). type/severity/auto_action 은 규칙에서 결정. */
  reason: string;
  /** 산출 근거 스냅샷(점수/임계값 등). */
  detail?: Record<string, unknown> | null;
}

/**
 * RiskService (03_IMPL §M7.4) — 위험 신호 생성/조회/집행.
 *
 * raise: reason → RISK_RULES 매핑으로 type/severity/auto_action 확정 → RiskSignal append →
 * RiskActionService.execute 로 auto_action 집행. 생성 사실은 AuditEvent('risk.signal.raised') 기록.
 * 하드필터 판정(hasActiveBlock)·require_confirm 플래그(needsConfirm)·read 모델을 제공한다.
 */
@Injectable()
export class RiskService {
  private readonly logger = new Logger(RiskService.name);

  constructor(
    private readonly repo: RiskSignalRepository,
    private readonly actions: RiskActionService,
  ) {}

  /** 위험 신호 1건 발생 + auto_action 집행. */
  async raise(input: RaiseRiskInput): Promise<RiskSignalRow> {
    const rule = resolveRiskRule(input.reason);
    const signal = await this.repo.create({
      userId: input.userId,
      jobId: input.jobId ?? null,
      type: rule.type,
      severity: rule.severity,
      reason: input.reason,
      detailJson: input.detail ?? null,
      autoAction: rule.autoAction,
      ruleVersion: RISK_RULE_VERSION,
    });
    this.logger.log(
      `risk.signal raised userId=${signal.userId} reason=${signal.reason} severity=${signal.severity} action=${signal.autoAction}`,
    );
    await this.actions.execute(signal);
    return signal;
  }

  /** 사용자 활성(미해소) 신호 목록(최신순). read 모델/대시보드(M8)용 내부 핸들러. */
  async listActive(userId: string): Promise<RiskSignalRow[]> {
    return this.repo.findActiveByUser(userId);
  }

  /**
   * 하드필터: 사용자에게 활성 block 신호가 있는지(03_IMPL §M7.5.4).
   * types 기본값은 매칭 하드 블록 대상(attendance/mobility/safety).
   */
  async hasActiveBlock(
    userId: string,
    jobId: string | null,
    types: RiskSignalType[] = ['attendance', 'mobility', 'safety'],
  ): Promise<boolean> {
    return this.repo.hasActiveBlock(userId, jobId, types);
  }

  /** 복지 차단(welfare block) 활성 여부 — WelfarePort.isWelfareBlocked 하드필터. */
  async hasWelfareBlock(userId: string): Promise<boolean> {
    return this.repo.hasActiveBlock(userId, null, ['welfare']);
  }

  /** require_confirm 플래그: 확정/신청 전 추가 확인이 필요한 활성 신호가 있는지(T7). */
  async needsConfirm(userId: string, jobId?: string | null): Promise<boolean> {
    const rows = await this.repo.findActiveByAction(userId, 'require_confirm', jobId ?? null);
    return rows.length > 0;
  }
}
