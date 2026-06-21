'use client';

import { useCallback, useState } from 'react';
import { getRiskSignals } from '@/lib/api';
import { usePolledQuery, POLL_INTERVAL_MS } from '@/lib/use-polled-query';
import { dateTime, num, SEVERITY_META, RISK_TYPE_LABELS } from '@/lib/format';
import { StateBlock, Panel, Badge, MetricCard } from '@/components/ui';

/**
 * Risk 화면 (/dashboard/risk, 03_IMPL §M8.8).
 * RiskSignalTable(severity 색상+텍스트 병기, 색맹 대응) + SeverityFilter/TypeFilter.
 * GET /v3/dashboard/risk-signals, 5분 폴링.
 */
const SEVERITIES = ['info', 'warn', 'block'] as const;
const TYPES = ['payout', 'welfare', 'safety', 'mobility', 'attendance'] as const;

export default function RiskPage() {
  const [severity, setSeverity] = useState('');
  const [type, setType] = useState('');

  const fetcher = useCallback(
    () =>
      getRiskSignals({
        severity: severity || undefined,
        type: type || undefined,
        size: 50,
      }),
    [severity, type],
  );
  const { data, error, isLoading } = usePolledQuery(fetcher, {
    intervalMs: POLL_INTERVAL_MS,
    deps: [severity, type],
  });

  return (
    <div>
      <div className="page-head" style={{ marginBottom: 16 }}>
        <h1>위험 신호</h1>
        <p>복지·안전·통근·지급·출근 위험 이벤트 목록 · 5분마다 자동 갱신</p>
      </div>

      {data && (
        <div className="card-grid" style={{ marginBottom: 16 }}>
          <MetricCard label="정보 (info)" value={num(data.summary.info)} />
          <MetricCard label="주의 (warn)" value={num(data.summary.warn)} />
          <MetricCard label="차단 (block)" value={num(data.summary.block)} />
        </div>
      )}

      <Panel
        title="필터"
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            <select className="select" value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="심각도 필터">
              <option value="">심각도 전체</option>
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {SEVERITY_META[s].label}
                </option>
              ))}
            </select>
            <select className="select" value={type} onChange={(e) => setType(e.target.value)} aria-label="유형 필터">
              <option value="">유형 전체</option>
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {RISK_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
        }
      >
        <StateBlock
          isLoading={isLoading}
          error={error}
          empty={!!data && data.items.length === 0}
          emptyText="조건에 맞는 위험 신호가 없습니다."
        />
        {data && data.items.length > 0 && (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">심각도</th>
                  <th scope="col">유형</th>
                  <th scope="col">사유</th>
                  <th scope="col">자동 조치</th>
                  <th scope="col">사업</th>
                  <th scope="col">발생 시각</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((it) => {
                  const sev = SEVERITY_META[it.severity] ?? {
                    label: it.severity,
                    color: '#94a3b8',
                    bg: 'rgba(148,163,184,0.15)',
                  };
                  return (
                    <tr key={it.id}>
                      <td>
                        <Badge text={sev.label} color={sev.color} bg={sev.bg} />
                      </td>
                      <td>{RISK_TYPE_LABELS[it.type] ?? it.type}</td>
                      <td>{it.reason}</td>
                      <td className="muted">{it.autoAction}</td>
                      <td>{it.programId ?? '-'}</td>
                      <td className="muted">{dateTime(it.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
