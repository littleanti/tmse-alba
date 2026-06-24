'use client';

import { useCallback, useState } from 'react';
import { getProgram } from '@/lib/api';
import { usePolledQuery, POLL_INTERVAL_MS } from '@/lib/use-polled-query';
import { num } from '@/lib/format';
import { StateBlock, Panel } from '@/components/ui';

/**
 * Map 화면 (/dashboard/map, 03_IMPL §M8.8).
 * 좌표 핀(공고·픽업·참여자)을 정적 SVG 산점도로 렌더한다.
 * Naver Map SDK 는 Mock 단계(좌표 정적 렌더, 03_IMPL §M8.9) — 외부 호출/키 불필요.
 * 데이터는 programs/{id}.mapPoints 에서 가져온다(사업 ID 입력).
 */
const PIN_META: Record<string, { label: string; color: string }> = {
  job: { label: '공고', color: '#2a6fb0' },
  pickup: { label: '픽업', color: '#d99a1c' },
  participant: { label: '참여자', color: '#0a7d2c' },
};

export default function MapPage() {
  const [programId, setProgramId] = useState('');
  const [submitted, setSubmitted] = useState('');

  const fetcher = useCallback(() => getProgram(submitted), [submitted]);
  const { data, error, isLoading } = usePolledQuery(fetcher, {
    intervalMs: POLL_INTERVAL_MS,
    enabled: submitted !== '',
    deps: [submitted],
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(programId.trim());
  }

  const points = data?.mapPoints ?? [];

  return (
    <div>
      <div className="page-head" style={{ marginBottom: 16 }}>
        <h1>지도</h1>
        <p>지역별 공고·픽업·참여자 좌표 핀 (정적 렌더 — 지도 SDK 는 실연동 전 Mock)</p>
      </div>

      <section className="panel" style={{ marginBottom: 16, maxWidth: 460 }}>
        <form onSubmit={submit} style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            style={{ flex: 1 }}
            placeholder="사업 ID (예: 7)"
            value={programId}
            onChange={(e) => setProgramId(e.target.value)}
            aria-label="사업 ID"
          />
          <button type="submit" className="btn">
            지도 보기
          </button>
        </form>
      </section>

      {submitted === '' ? (
        <p className="muted">사업 ID 를 입력하면 해당 사업의 좌표 핀을 표시합니다.</p>
      ) : (
        <>
          <StateBlock isLoading={isLoading} error={error} empty={!!data && points.length === 0} emptyText="좌표 데이터가 없습니다." />
          {data && points.length > 0 && (
            <Panel title={`${data.programName} — 좌표 핀 ${num(points.length)}개`}>
              <ScatterMap points={points} />
              <Legend />
            </Panel>
          )}
        </>
      )}
    </div>
  );
}

function ScatterMap({
  points,
}: {
  points: Array<{ type: string; lat: number; lng: number; count: number }>;
}) {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const padLat = (maxLat - minLat || 0.01) * 0.1;
  const padLng = (maxLng - minLng || 0.01) * 0.1;
  const W = 640;
  const H = 380;

  const x = (lng: number) =>
    ((lng - (minLng - padLng)) / ((maxLng + padLng) - (minLng - padLng) || 1)) * W;
  const y = (lat: number) =>
    H - ((lat - (minLat - padLat)) / ((maxLat + padLat) - (minLat - padLat) || 1)) * H;

  return (
    <div className="table-scroll">
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        style={{
          background: 'radial-gradient(circle at 30% 40%, #eaf1ea, #e2e9e2)',
          borderRadius: 14,
          border: '1px solid var(--border)',
          maxWidth: '100%',
        }}
        role="img"
        aria-label="좌표 산점도 지도"
      >
        {points.map((p, i) => {
          const meta = PIN_META[p.type] ?? { label: p.type, color: '#94a3b8' };
          const r = 6 + Math.min(14, p.count * 2);
          return (
            <g key={`${p.type}-${i}`}>
              <circle cx={x(p.lng)} cy={y(p.lat)} r={r} fill={meta.color} fillOpacity={0.55} stroke={meta.color} />
              <text x={x(p.lng)} y={y(p.lat) + 4} textAnchor="middle" fontSize="11" fill="#19231d" fontWeight={700}>
                {p.count}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Legend() {
  return (
    <div style={{ display: 'flex', gap: 16, marginTop: 12, flexWrap: 'wrap' }}>
      {Object.entries(PIN_META).map(([k, m]) => (
        <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 12, height: 12, borderRadius: 99, background: m.color, display: 'inline-block' }} />
          <span className="muted">{m.label}</span>
        </span>
      ))}
    </div>
  );
}
