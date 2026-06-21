import { MetricsService, METRIC_NAMES } from './metrics.service';
import { InMemoryMetricsExporterAdapter } from './adapters/in-memory-metrics-exporter.adapter';

function build() {
  const exporter = new InMemoryMetricsExporterAdapter();
  const svc = new MetricsService(exporter);
  return { exporter, svc };
}

describe('MetricsService (03_IMPL §M9.8) — T-12', () => {
  it('자동화율: 성공/시도 누적으로 게이지 갱신', () => {
    const { exporter, svc } = build();
    svc.recordAutomationOutcome('payout', true);
    svc.recordAutomationOutcome('payout', false);
    // 전체 게이지(라벨 없음) = 1/2
    expect(exporter.gauge(METRIC_NAMES.AUTOMATION_RATE)).toBeCloseTo(0.5, 4);
  });

  it('지급률: paid/(paid+failed)', () => {
    const { svc } = build();
    svc.recordPayoutOutcome(true);
    svc.recordPayoutOutcome(true);
    svc.recordPayoutOutcome(false);
    expect(svc.snapshot('24h').payoutSuccessRate).toBeCloseTo(0.6667, 3);
  });

  it('노쇼율: no_show/확정 신청', () => {
    const { svc } = build();
    svc.recordConfirmation(false);
    svc.recordConfirmation(false);
    svc.recordConfirmation(false);
    svc.recordNoShow('app-1'); // = 확정+노쇼 1건
    // 4 확정 중 1 노쇼
    expect(svc.snapshot('24h').noShowRate).toBeCloseTo(0.25, 4);
  });

  it('실패 카운터 누적(automation_failures_total)', () => {
    const { exporter, svc } = build();
    svc.recordAutomationFailure('payout', 'payout.pg_timeout');
    svc.recordAutomationFailure('payout', 'payout.pg_timeout');
    expect(exporter.counterTotal(METRIC_NAMES.AUTOMATION_FAILURES_TOTAL)).toBe(2);
  });

  it('분모 0 → 비율 0(예외 없음)', () => {
    const { svc } = build();
    const s = svc.snapshot('24h');
    expect(s.automationRate).toBe(0);
    expect(s.payoutSuccessRate).toBe(0);
    expect(s.noShowRate).toBe(0);
  });

  it('재시도 백로그 게이지', () => {
    const { exporter, svc } = build();
    svc.setRetryBacklog('retry:payout', 6);
    expect(exporter.gauge(METRIC_NAMES.RETRY_BACKLOG, { queue: 'retry:payout' })).toBe(6);
    expect(svc.snapshot('24h').retryBacklog).toBe(6);
  });
});
