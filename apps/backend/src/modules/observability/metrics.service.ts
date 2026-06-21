import { Inject, Injectable } from '@nestjs/common';
import {
  METRICS_EXPORTER_PORT,
  type MetricsExporterPort,
} from './ports/metrics-exporter.port';

/** OTel 지표 이름 (03_IMPL §M9.8 표) — 단일 출처. */
export const METRIC_NAMES = {
  AUTOMATION_RATE: 'automation_rate',
  PAYOUT_SUCCESS_RATE: 'payout_success_rate',
  NO_SHOW_RATE: 'no_show_rate',
  AUTOMATION_FAILURES_TOTAL: 'automation_failures_total',
  RETRY_BACKLOG: 'retry_backlog',
} as const;

interface RateState {
  num: number;
  den: number;
}

/**
 * MetricsService (03_IMPL §M9.8) — 자동화율/지급률/노쇼율 + 실패/백로그 지표.
 *
 * 원천 카운트(성공/실패, 노쇼/확정)를 누적하고, 파생 비율을 게이지로 노출한다(Collector rate 파생 대체).
 * - automation_rate: stage 별 성공/시도 누적 → stage 라벨 게이지 + 전체 게이지.
 * - payout_success_rate: paid/(paid+failed).
 * - no_show_rate: no_show/확정 신청.
 * 모든 비율은 분모 0 → 0(예외 없음). MetricsExporterPort 뒤에서 OTel/인메모리 교체.
 */
@Injectable()
export class MetricsService {
  private readonly automationByStage = new Map<string, RateState>();
  private readonly automationAll: RateState = { num: 0, den: 0 };
  private readonly payout: RateState = { num: 0, den: 0 };
  private readonly noShow: RateState = { num: 0, den: 0 };
  private retryBacklog = 0;

  constructor(
    @Inject(METRICS_EXPORTER_PORT) private readonly exporter: MetricsExporterPort,
  ) {}

  /** 자동화 단계 성공/실패 1건 기록(자동화율). stage: match|mobility|attendance|payout 등. */
  recordAutomationOutcome(stage: string, success: boolean): void {
    const s = this.automationByStage.get(stage) ?? { num: 0, den: 0 };
    s.den += 1;
    if (success) s.num += 1;
    this.automationByStage.set(stage, s);
    this.automationAll.den += 1;
    if (success) this.automationAll.num += 1;
    this.exporter.recordGauge(METRIC_NAMES.AUTOMATION_RATE, rate(s), { stage });
    this.exporter.recordGauge(METRIC_NAMES.AUTOMATION_RATE, rate(this.automationAll));
  }

  /** 지급 성공/실패 1건 기록(지급률). */
  recordPayoutOutcome(success: boolean, provider = 'mock'): void {
    this.payout.den += 1;
    if (success) this.payout.num += 1;
    this.exporter.recordGauge(METRIC_NAMES.PAYOUT_SUCCESS_RATE, rate(this.payout), { provider });
  }

  /** 확정 신청 1건 + 노쇼 여부 기록(노쇼율). */
  recordConfirmation(noShow: boolean, programId = 'all'): void {
    this.noShow.den += 1;
    if (noShow) this.noShow.num += 1;
    this.exporter.recordGauge(METRIC_NAMES.NO_SHOW_RATE, rate(this.noShow), { program_id: programId });
  }

  /** 노쇼 1건(확정 신청도 함께 카운트). */
  recordNoShow(_applicationId: string, programId = 'all'): void {
    this.recordConfirmation(true, programId);
  }

  /** 자동화 실패 누적 카운터(type/cause_key 라벨). */
  recordAutomationFailure(type: string, causeKey: string): void {
    this.exporter.addCounter(METRIC_NAMES.AUTOMATION_FAILURES_TOTAL, 1, {
      type,
      cause_key: causeKey,
    });
  }

  /** 미해결 재시도 백로그 게이지 갱신. */
  setRetryBacklog(queue: string, length: number): void {
    this.retryBacklog = length;
    this.exporter.recordGauge(METRIC_NAMES.RETRY_BACKLOG, length, { queue });
  }

  /** GET /v3/observability/metrics 스냅샷(파생 비율 + 백로그). */
  snapshot(window: string) {
    return {
      window,
      automationRate: round4(rate(this.automationAll)),
      payoutSuccessRate: round4(rate(this.payout)),
      noShowRate: round4(rate(this.noShow)),
      retryBacklog: this.retryBacklog,
    };
  }
}

function rate(s: RateState): number {
  return s.den > 0 ? s.num / s.den : 0;
}

function round4(n: number): number {
  return +n.toFixed(4);
}
