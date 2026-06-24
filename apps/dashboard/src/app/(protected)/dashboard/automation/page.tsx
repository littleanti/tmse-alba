'use client';

import { useCallback } from 'react';
import { getOverview } from '@/lib/api';
import { usePolledQuery, POLL_INTERVAL_MS } from '@/lib/use-polled-query';
import { num, pct } from '@/lib/format';
import { MetricCard, StateBlock, Panel, BarChart } from '@/components/ui';

/**
 * Automation 화면 (/dashboard/automation, 03_IMPL §M8.8).
 * AutomationRateChart + FailureBreakdown + RetryQueueWidget.
 * overview.automation 블록 소비, 5분 폴링.
 */
export default function AutomationPage() {
  const fetcher = useCallback(() => getOverview(), []);
  const { data, error, isLoading } = usePolledQuery(fetcher, {
    intervalMs: POLL_INTERVAL_MS,
  });

  return (
    <div>
      <div className="page-head" style={{ marginBottom: 16 }}>
        <h1>자동화</h1>
        <p>자동화율·실패율·재시도 현황 · 5분마다 자동 갱신</p>
      </div>

      <StateBlock isLoading={isLoading} error={error} />

      {data && (
        <>
          <div className="card-grid">
            <MetricCard label="자동화율" value={pct(data.automation.automationRate)} sub="완료검증·지급성공 평균" />
            <MetricCard label="실패율" value={pct(data.automation.failureRate)} sub="지급 요청 대비 실패" />
            <MetricCard label="재시도 대기" value={num(data.automation.retrying)} />
          </div>

          <Panel title="자동화율 / 실패율">
            <BarChart
              max={1}
              data={[
                { label: '자동화율', value: data.automation.automationRate, display: pct(data.automation.automationRate), color: '#0a7d2c' },
                { label: '실패율', value: data.automation.failureRate, display: pct(data.automation.failureRate), color: '#c0392b' },
              ]}
            />
          </Panel>

          <Panel title="단계별 자동 확인율">
            <BarChart
              max={1}
              data={[
                { label: '자동 신청', value: data.metrics.auto_apply_completion_rate.value, display: pct(data.metrics.auto_apply_completion_rate.value), color: '#0a7d2c' },
                { label: '탑승 확인', value: data.metrics.boarding_confirmation_rate.value, display: pct(data.metrics.boarding_confirmation_rate.value), color: '#0a7d2c' },
                { label: '출근 확인', value: data.metrics.checkin_confirmation_rate.value, display: pct(data.metrics.checkin_confirmation_rate.value), color: '#0a7d2c' },
                { label: '완료 검증', value: data.metrics.work_completion_verification_rate.value, display: pct(data.metrics.work_completion_verification_rate.value), color: '#0a7d2c' },
                { label: '지급 성공', value: data.metrics.payout_success_rate.value, display: pct(data.metrics.payout_success_rate.value), color: '#0a7d2c' },
              ]}
            />
          </Panel>
        </>
      )}
    </div>
  );
}
