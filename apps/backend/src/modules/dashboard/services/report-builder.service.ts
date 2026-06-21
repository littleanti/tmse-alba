import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  METRIC_SOURCE_PORT,
  type MetricSourcePort,
} from '../ports/metric-source.port';
import { MetricCalculatorService } from './metric-calculator.service';
import { computeBudget } from '../domain/budget.calc';
import {
  monthPeriod,
  quarterPeriod,
  type Period,
} from '../domain/period';
import {
  monthlyReportId,
  quarterlyReportId,
  type MonthlyReport,
} from '../domain/report';

/**
 * ReportBuilderService (03_IMPL §M8.4.4) — 월간/분기 리포트 데이터 조립.
 *
 * 지표는 MetricCalculator(원천 집계)에서, 예산 분리는 순수 함수 computeBudget 으로 산출한다.
 * 리포트 JSON 은 CSV/PDF 출력의 단일 소스이므로 세 출력 수치 일치를 보장한다.
 */
@Injectable()
export class ReportBuilderService {
  constructor(
    @Inject(METRIC_SOURCE_PORT) private readonly source: MetricSourcePort,
    private readonly calculator: MetricCalculatorService,
  ) {}

  /** 월간 리포트 데이터 생성. 사업 미존재/타기관이면 NotFound 위임을 위해 null 반환. */
  async buildMonthly(programId: string, year: number, month: number): Promise<MonthlyReport | null> {
    const period = monthPeriod(year, month);
    return this.build(programId, period, {
      reportId: monthlyReportId(programId, year, month),
      periodMeta: { type: 'monthly', year, month },
    });
  }

  /** 분기 리포트 데이터 생성. */
  async buildQuarterly(
    programId: string,
    year: number,
    quarter: number,
  ): Promise<MonthlyReport | null> {
    const period = quarterPeriod(year, quarter);
    return this.build(programId, period, {
      reportId: quarterlyReportId(programId, year, quarter),
      periodMeta: { type: 'quarterly', year, quarter },
    });
  }

  /** reportId 로 월간/분기 리포트를 재구성(rpt_{YYYY-MM}_prog{id} / rpt_{YYYY-Q#}_prog{id}). */
  async buildByReportId(reportId: string): Promise<MonthlyReport | null> {
    const monthly = /^rpt_(\d{4})-(\d{2})_prog(.+)$/.exec(reportId);
    if (monthly) {
      return this.buildMonthly(monthly[3], Number(monthly[1]), Number(monthly[2]));
    }
    const quarterly = /^rpt_(\d{4})-Q([1-4])_prog(.+)$/.exec(reportId);
    if (quarterly) {
      return this.buildQuarterly(quarterly[3], Number(quarterly[1]), Number(quarterly[2]));
    }
    throw new NotFoundException('invalid reportId');
  }

  private async build(
    programId: string,
    period: Period,
    meta: { reportId: string; periodMeta: MonthlyReport['period'] },
  ): Promise<MonthlyReport | null> {
    const prog = await this.source.getProgram(programId);
    if (!prog) return null;

    const { bundle, ruleVersion } = await this.calculator.computeAll(
      prog.agencyId,
      programId,
      period,
    );
    const payouts = await this.source.listPayoutRows({
      agencyId: prog.agencyId,
      programId,
      period,
    });
    const exec = computeBudget(prog.budgetTotal, payouts);
    const completions = bundle.work_completion_verification_rate;

    return {
      reportId: meta.reportId,
      program: { id: programId, name: prog.programName },
      period: meta.periodMeta,
      kpis: {
        participant_count: bundle.participant_count.value,
        completions_verified: completions.numerator ?? 0,
        no_show_rate: bundle.no_show_rate.value,
        payout_success_rate: bundle.payout_success_rate.value,
        budget_execution_rate: bundle.budget_execution_rate.value,
      },
      budget: {
        executed: exec.executed,
        supportAmount: exec.supportAmount,
        employerAmount: exec.employerAmount,
      },
      ruleVersion: ruleVersion ?? prog.ruleVersion,
      generatedAt: new Date().toISOString(),
    };
  }
}
