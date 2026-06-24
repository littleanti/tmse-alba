'use client';

import { useCallback } from 'react';
import { getOverview, type MetricKey } from '@/lib/api';
import { usePolledQuery, POLL_INTERVAL_MS } from '@/lib/use-polled-query';
import {
  METRIC_LABELS,
  formatMetric,
  dateTime,
  num,
  pct,
} from '@/lib/format';
import { MetricCard, StateBlock, Panel } from '@/components/ui';

/**
 * Overview 화면 (/dashboard, 03_IMPL §M8.8).
 * TodayFlowStrip(신청→매칭→통근→출근→완료→지급) + MetricCardGrid(10종) + AutomationGauge.
 * GET /v3/dashboard/overview, 5분 폴링.
 */
const METRIC_ORDER: MetricKey[] = [
  'auto_apply_completion_rate',
  'match_confirmation_rate',
  'boarding_confirmation_rate',
  'checkin_confirmation_rate',
  'work_completion_verification_rate',
  'payout_success_rate',
  'no_show_rate',
  'budget_execution_rate',
  'participant_count',
  'high_risk_alert_count',
];

export default function OverviewPage() {
  const fetcher = useCallback(() => getOverview(), []);
  const { data, error, isLoading, isFetching } = usePolledQuery(fetcher, {
    intervalMs: POLL_INTERVAL_MS,
  });

  return (
    <div>
      <div className="page-head" style={{ marginBottom: 16 }}>
        <h1>개요</h1>
        <p>
          오늘의 자동화 현황과 핵심 지표 10종 · 5분마다 자동 갱신
          {data ? ` · 갱신 ${dateTime(data.generatedAt)}` : ''}
          {isFetching && data ? ' · 갱신 중…' : ''}
        </p>
      </div>

      <StateBlock isLoading={isLoading} error={error} />

      {data && (
        <>
          <Panel title="오늘의 흐름">
            <div className="flow-strip">
              <FlowStep n={data.today.applications} t="신청" />
              <Arrow />
              <FlowStep n={data.today.matchesConfirmed} t="매칭 확정" />
              <Arrow />
              <FlowStep n={data.today.boardings} t="탑승" />
              <Arrow />
              <FlowStep n={data.today.checkIns} t="출근" />
              <Arrow />
              <FlowStep n={data.today.completionsVerified} t="완료 검증" />
              <Arrow />
              <FlowStep n={data.today.payoutsPaid} t="지급" accent />
            </div>
          </Panel>

          <h2 className="section-title">핵심 지표 10종</h2>
          <div className="card-grid">
            {METRIC_ORDER.map((key) => {
              const m = data.metrics[key];
              const meta = METRIC_LABELS[key];
              const sub =
                meta.kind === 'ratio' && m.denominator
                  ? `${num(m.numerator ?? 0)} / ${num(m.denominator)}`
                  : undefined;
              // 노쇼율은 낮을수록 좋음(주의 톤), 고위험 알림 수는 차단 톤.
              const tone =
                key === 'no_show_rate'
                  ? ('warn' as const)
                  : key === 'high_risk_alert_count'
                    ? ('err' as const)
                    : undefined;
              const bar =
                meta.kind === 'ratio'
                  ? { ratio: m.value, warn: key === 'no_show_rate' }
                  : undefined;
              return (
                <MetricCard
                  key={key}
                  label={meta.label}
                  value={formatMetric(key, m.value)}
                  sub={sub}
                  tone={tone}
                  bar={bar}
                />
              );
            })}
          </div>

          <h2 className="section-title">자동화 현황</h2>
          <div className="card-grid">
            <MetricCard label="자동화율" value={pct(data.automation.automationRate)} />
            <MetricCard label="실패율" value={pct(data.automation.failureRate)} />
            <MetricCard label="재시도 대기" value={num(data.automation.retrying)} />
            <MetricCard
              label="캐시"
              value={data.cache.hit ? '히트' : '미스'}
              sub={`stale ${data.cache.staleSeconds}s`}
            />
          </div>
        </>
      )}
    </div>
  );
}

function FlowStep({ n, t, accent }: { n: number; t: string; accent?: boolean }) {
  return (
    <div className={`flow-step${accent ? ' accent' : ''}`}>
      <div className="n">{num(n)}</div>
      <div className="t">{t}</div>
    </div>
  );
}

function Arrow() {
  return (
    <span className="flow-arrow" aria-hidden="true">
      →
    </span>
  );
}
