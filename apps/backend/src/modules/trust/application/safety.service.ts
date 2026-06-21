import { Injectable } from '@nestjs/common';
import { RiskService } from './risk.service';
import {
  classifyWorkRisk,
  FAMILY_NOTICE_REASON,
  workRiskScore,
  type FamilyNoticeKind,
  type WorkRiskInput,
  type WorkRiskLevel,
} from './safety.logic';
import type { RiskSignalRow } from '../entities/risk-signal.entity';

/**
 * SafetyService (03_IMPL §M7.5.5, PRD §11.3) — 고위험 작업 판정 + 가족 선택 알림 발행.
 *
 * - assessWork: 공고 작업강도/자세/짐무게 → normal/warn/block. warn→high_risk_work_warn(notify_user),
 *   block→high_risk_work_block(block_match) 신호를 발행한다(T11). normal 은 신호 없음.
 * - notifyFamilyStage: 출발/도착/귀가 단계를 RiskSignal(safety,info,notify_family)로 발행한다(T12).
 *   동의/연락처 발송 여부는 RiskActionService.notifyFamily 가 결정한다(미동의 시 미발송).
 */
@Injectable()
export class SafetyService {
  constructor(private readonly risk: RiskService) {}

  /** 작업 위험 분류만(부작용 없음). 순수 함수 위임. */
  classify(job: WorkRiskInput): WorkRiskLevel {
    return classifyWorkRisk(job);
  }

  /**
   * 공고 위험 평가 후 신호 발행. 반환: 분류 결과(+발행 신호, normal 이면 null).
   */
  async assessWork(
    userId: string,
    jobId: string | null,
    job: WorkRiskInput,
  ): Promise<{ level: WorkRiskLevel; signal: RiskSignalRow | null }> {
    const level = classifyWorkRisk(job);
    if (level === 'normal') return { level, signal: null };
    const reason = level === 'block' ? 'high_risk_work_block' : 'high_risk_work_warn';
    const signal = await this.risk.raise({
      userId,
      jobId,
      reason,
      detail: { ...job, riskScore: workRiskScore(job), level },
    });
    return { level, signal };
  }

  /** 가족 선택 알림 단계 발행(출발/도착/귀가). RiskActionService 가 동의 시에만 발송한다. */
  async notifyFamilyStage(
    userId: string,
    jobId: string | null,
    kind: FamilyNoticeKind,
  ): Promise<RiskSignalRow> {
    return this.risk.raise({
      userId,
      jobId,
      reason: FAMILY_NOTICE_REASON[kind],
      detail: { stage: kind },
    });
  }

  /** 안전 이상(사고) 발행 — 가족 알림 + block. */
  async reportIncident(userId: string, jobId: string | null): Promise<RiskSignalRow> {
    return this.risk.raise({ userId, jobId, reason: 'safety_incident' });
  }
}
