import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ROLLUP_JOB_PORT, type RollupJobPort, type RollupTrigger } from '../ports/rollup-job.port';
import {
  METRIC_SOURCE_PORT,
  type MetricSourcePort,
} from '../ports/metric-source.port';
import { DashboardMetricRepository } from '../dashboard-metric.repository';
import { MetricCalculatorService } from './metric-calculator.service';
import {
  dayPeriod,
  monthPeriod,
  quarterPeriod,
  type Period,
} from '../domain/period';

/**
 * MetricRollupService (03_IMPL §M8.5.1) — 하이브리드 집계 파이프라인.
 *
 * 5분 주기(interval): 오늘(daily) 기간 10종 지표를 기관/사업(+전체롤업) 단위로 산출 → 멱등 upsert.
 * 일 경계(daily_boundary): 전일 daily 확정 스냅샷.
 * 월 경계(monthly_boundary): 직전 월(monthly) + 직전 분기(quarterly) 스냅샷.
 *
 * 멱등성: DashboardMetricRepository.upsertBundle 이 유니크 제약으로 같은 기간 2회 롤업 시
 * 행 중복을 만들지 않는다(테스트 §M8.11 "멱등 롤업").
 */
@Injectable()
export class MetricRollupService implements OnModuleInit {
  private readonly logger = new Logger(MetricRollupService.name);

  constructor(
    @Inject(ROLLUP_JOB_PORT) private readonly scheduler: RollupJobPort,
    @Inject(METRIC_SOURCE_PORT) private readonly source: MetricSourcePort,
    private readonly calculator: MetricCalculatorService,
    private readonly repo: DashboardMetricRepository,
  ) {}

  onModuleInit(): void {
    this.scheduler.register((trigger) => this.runRollup(trigger));
    this.scheduler.start();
  }

  /** 트리거에 맞는 기간 집합을 롤업. now 주입 가능(테스트 결정성). */
  async runRollup(trigger: RollupTrigger, now: Date = new Date()): Promise<void> {
    const periods = this.periodsFor(trigger, now);
    const agencies = await this.discoverAgencies();
    for (const agencyId of agencies) {
      const programIds = await this.source.listProgramIds(agencyId);
      for (const period of periods) {
        // 기관 전체 롤업(program_id NULL).
        await this.rollupOne(agencyId, null, period);
        // 사업별 롤업.
        for (const programId of programIds) {
          await this.rollupOne(agencyId, programId, period);
        }
      }
    }
    this.logger.debug(`rollup 완료 trigger=${trigger} agencies=${agencies.length}`);
  }

  private async rollupOne(
    agencyId: string,
    programId: string | null,
    period: Period,
  ): Promise<void> {
    const { bundle, ruleVersion } = await this.calculator.computeAll(agencyId, programId, period);
    await this.repo.upsertBundle(agencyId, programId, period, bundle, ruleVersion);
  }

  private periodsFor(trigger: RollupTrigger, now: Date): Period[] {
    switch (trigger) {
      case 'interval':
        return [dayPeriod(now, 'realtime'), dayPeriod(now, 'daily')];
      case 'daily_boundary': {
        const yesterday = new Date(now);
        yesterday.setUTCDate(yesterday.getUTCDate() - 1);
        return [dayPeriod(yesterday, 'daily')];
      }
      case 'monthly_boundary': {
        // 직전 월 + 직전 분기.
        const y = now.getUTCFullYear();
        const m = now.getUTCMonth() + 1; // 1~12
        const prevMonth = m === 1 ? 12 : m - 1;
        const prevMonthYear = m === 1 ? y - 1 : y;
        const periods: Period[] = [monthPeriod(prevMonthYear, prevMonth)];
        const curQuarter = Math.floor((m - 1) / 3) + 1;
        const prevQuarter = curQuarter === 1 ? 4 : curQuarter - 1;
        const prevQuarterYear = curQuarter === 1 ? y - 1 : y;
        periods.push(quarterPeriod(prevQuarterYear, prevQuarter));
        return periods;
      }
    }
  }

  /**
   * 롤업 대상 기관 식별. MetricSourcePort 가 기관 목록을 노출하면 그것을, 아니면
   * listProgramIds 가 적용되는 알려진 기관만 처리(MVP). 여기서는 source 의 보강 메서드를 사용.
   */
  private async discoverAgencies(): Promise<string[]> {
    const src = this.source as MetricSourcePort & {
      listAgencyIds?: () => Promise<string[]>;
    };
    if (typeof src.listAgencyIds === 'function') {
      return src.listAgencyIds();
    }
    return [];
  }
}
