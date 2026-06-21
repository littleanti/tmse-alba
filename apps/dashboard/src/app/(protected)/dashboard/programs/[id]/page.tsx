'use client';

import { useCallback } from 'react';
import { useParams } from 'next/navigation';
import { getProgram } from '@/lib/api';
import { usePolledQuery, POLL_INTERVAL_MS } from '@/lib/use-polled-query';
import { krw, num, pct } from '@/lib/format';
import { MetricCard, StateBlock, Panel, BarChart } from '@/components/ui';

/**
 * Program 상세 (/dashboard/programs/[id], 03_IMPL §M8.8).
 * BudgetBreakdownChart(지원금/구인자부담 분리) + ParticipantTable + JobStatus +
 * 지급 현황 + PolicyPanel(support_policy·ruleVersion read-only, 우선순위 S).
 */
export default function ProgramDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const fetcher = useCallback(() => getProgram(id), [id]);
  const { data, error, isLoading } = usePolledQuery(fetcher, {
    intervalMs: POLL_INTERVAL_MS,
    deps: [id],
  });

  return (
    <div>
      <div className="page-head" style={{ marginBottom: 16 }}>
        <h1>{data ? data.programName : `사업 #${id}`}</h1>
        <p>
          {data
            ? `${data.budgetCode} · ${data.period.start} ~ ${data.period.end}`
            : '사업별 예산·참여자·완료·지급 현황'}
        </p>
      </div>

      <StateBlock isLoading={isLoading} error={error} />

      {data && (
        <>
          <div className="card-grid">
            <MetricCard label="참여자 (전체/활성)" value={`${num(data.participants.total)} / ${num(data.participants.active)}`} />
            <MetricCard label="완료 검증 / 반려" value={`${num(data.completion.verified)} / ${num(data.completion.rejected)}`} />
            <MetricCard label="노쇼율" value={pct(data.metrics.no_show_rate.value)} />
            <MetricCard label="지급 성공률" value={pct(data.metrics.payout_success_rate.value)} />
          </div>

          <Panel title="예산 집행 (지원금 / 구인자 부담 분리)">
            <div className="card-grid" style={{ marginBottom: 16 }}>
              <MetricCard label="배정 예산" value={krw(data.budget.total)} />
              <MetricCard label="집행액" value={krw(data.budget.executed)} sub={`집행률 ${pct(data.budget.executionRate)}`} />
              <MetricCard label="잔여 예산" value={krw(data.budget.remaining)} />
            </div>
            <BarChart
              max={data.budget.total || undefined}
              data={[
                { label: '기관 지원금', value: data.budget.supportAmount, display: krw(data.budget.supportAmount), color: '#38bdf8' },
                { label: '구인자 부담', value: data.budget.employerAmount, display: krw(data.budget.employerAmount), color: '#a78bfa' },
                { label: '잔여', value: data.budget.remaining, display: krw(data.budget.remaining), color: '#334155' },
              ]}
            />
          </Panel>

          <Panel title="공고 상태">
            <div className="card-grid">
              <MetricCard label="모집 중 (open)" value={num(data.jobs.open)} />
              <MetricCard label="채워짐 (filled)" value={num(data.jobs.filled)} />
              <MetricCard label="완료 (done)" value={num(data.jobs.done)} />
              <MetricCard label="취소 (cancelled)" value={num(data.jobs.cancelled)} />
            </div>
          </Panel>

          <Panel title="지급 현황">
            <div className="card-grid">
              <MetricCard label="지급 완료" value={num(data.payouts.paid)} />
              <MetricCard label="대기" value={num(data.payouts.pending)} />
              <MetricCard label="실패" value={num(data.payouts.failed)} />
              <MetricCard label="보류" value={num(data.payouts.held)} />
            </div>
          </Panel>

          <PolicyPanel ruleVersion={data.ruleVersion} supportPolicy={data.supportPolicy} />
        </>
      )}
    </div>
  );
}

/** 정책값·룰 버전 확인 패널(read-only, 우선순위 S — 03_IMPL §M8.8/§M8.1.9). */
function PolicyPanel({
  ruleVersion,
  supportPolicy,
}: {
  ruleVersion: string | null;
  supportPolicy: Record<string, unknown>;
}) {
  const entries = Object.entries(supportPolicy ?? {});
  return (
    <Panel title="정책값 · 적용 룰 버전 (읽기 전용)">
      <p className="muted" style={{ marginTop: 0 }}>
        적용 WelfareRule 버전: <strong>{ruleVersion ?? '미지정'}</strong>
      </p>
      {entries.length === 0 ? (
        <p className="muted">설정된 지원 정책(support_policy)이 없습니다.</p>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">정책 항목</th>
                <th scope="col">값</th>
              </tr>
            </thead>
            <tbody>
              {entries.map(([k, v]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
