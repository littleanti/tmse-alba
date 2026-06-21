import { Inject, Injectable } from '@nestjs/common';
import {
  METRIC_SOURCE_PORT,
  type MetricScope,
  type MetricSourcePort,
} from '../ports/metric-source.port';
import {
  computeMetrics,
  type MetricBundle,
  type MetricSourceCounts,
} from '../domain/metrics.calc';
import type { Period } from '../domain/period';

/**
 * MetricCalculatorService (03_IMPL §M8.6) — 핵심 지표 10종 산출 오케스트레이션.
 *
 * SQL 의존부(원천 행 집계)는 MetricSourcePort 가 담당하고, 분자/분모/value 계산은
 * 순수 함수 computeMetrics() 가 담당한다. 본 서비스는 포트에서 카운트를 모아 순수 함수에 넘긴다.
 * 따라서 DB 없이 포트 스텁만으로 정합성 테스트가 가능하다(테스트 §M8.11 "지표 정합성").
 */
@Injectable()
export class MetricCalculatorService {
  constructor(
    @Inject(METRIC_SOURCE_PORT) private readonly source: MetricSourcePort,
  ) {}

  /** (agency, program, period) 단위 지표 10종 산출 + 적용 룰버전 반환. */
  async computeAll(
    agencyId: string,
    programId: string | null,
    period: Period,
  ): Promise<{ bundle: MetricBundle; ruleVersion: string | null }> {
    const scope: MetricScope = { agencyId, programId, period };

    const [
      autoApply,
      matchConf,
      boardings,
      checkIns,
      completions,
      payouts,
      noShows,
      participants,
      highRisk,
      payoutRows,
    ] = await Promise.all([
      this.source.countAutoApply(scope),
      this.source.countMatchConfirmation(scope),
      this.source.countBoardings(scope),
      this.source.countCheckIns(scope),
      this.source.countCompletionProofs(scope),
      this.source.countPayouts(scope),
      this.source.countNoShows(scope),
      this.source.countParticipants(scope),
      this.source.countHighRiskAlerts(scope),
      this.source.listPayoutRows(scope),
    ]);

    let programBudget = 0;
    let ruleVersion: string | null = null;
    if (programId) {
      const prog = await this.source.getProgram(programId);
      programBudget = prog?.budgetTotal ?? 0;
      ruleVersion = prog?.ruleVersion ?? null;
    } else {
      // 기관 전체 롤업: 소속 사업 예산 합산.
      const ids = await this.source.listProgramIds(agencyId);
      for (const id of ids) {
        const prog = await this.source.getProgram(id);
        programBudget += prog?.budgetTotal ?? 0;
        if (!ruleVersion && prog?.ruleVersion) ruleVersion = prog.ruleVersion;
      }
    }

    const counts: MetricSourceCounts = {
      autoApplyCompleted: autoApply.completed,
      applyAttempts: autoApply.attempts,
      applicationsConfirmed: matchConf.confirmed,
      recommendationsApplied: matchConf.applied,
      boardingsDone: boardings.done,
      boardingsRequired: boardings.required,
      checkIns,
      completionsVerified: completions.verified,
      completionsTotal: completions.total,
      payoutsPaid: payouts.paid,
      payoutsRequested: payouts.requested,
      noShows,
      participants,
      highRiskAlerts: highRisk,
    };

    const bundle = computeMetrics(counts, { programBudget, payouts: payoutRows });
    return { bundle, ruleVersion };
  }
}
