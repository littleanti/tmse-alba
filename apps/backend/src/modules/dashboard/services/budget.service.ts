import { Inject, Injectable } from '@nestjs/common';
import {
  METRIC_SOURCE_PORT,
  type MetricScope,
  type MetricSourcePort,
} from '../ports/metric-source.port';
import { computeBudget, type BudgetExecution } from '../domain/budget.calc';
import type { Period } from '../domain/period';

/**
 * BudgetService (03_IMPL §M8.5.3) — 예산 집행 + 지원금/구인자부담 분리.
 * 원천 Payout 행은 MetricSourcePort 로 읽고, 분리 계산은 순수 함수 computeBudget() 에 위임한다.
 */
@Injectable()
export class BudgetService {
  constructor(@Inject(METRIC_SOURCE_PORT) private readonly source: MetricSourcePort) {}

  /** 사업 예산 집행 분리 계산. 사업 미존재 시 null. */
  async forProgram(programId: string, period: Period): Promise<BudgetExecution | null> {
    const prog = await this.source.getProgram(programId);
    if (!prog) return null;
    const scope: MetricScope = { agencyId: prog.agencyId, programId, period };
    const payouts = await this.source.listPayoutRows(scope);
    return computeBudget(prog.budgetTotal, payouts);
  }
}
