'use client';

import type { ReactNode } from 'react';

/**
 * 지표 카드 — 값 + 보조(분자/분모) 텍스트.
 * tone 으로 주의(warn)/차단(err) 상태 색을, bar 로 비율 진행 막대를 표시한다
 * (docs/대시보드 목업.dc.html 핵심 지표 10종 카드).
 */
export function MetricCard({
  label,
  value,
  sub,
  tone,
  bar,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'warn' | 'err';
  /** 0~1 비율 → 진행 막대(warn=true 면 황색). */
  bar?: { ratio: number; warn?: boolean };
}) {
  const toneClass = tone ? ` tone-${tone}` : '';
  return (
    <div className={`metric-card${toneClass}`}>
      <p className="label">{label}</p>
      <p className="value">{value}</p>
      {bar ? (
        <div className={`metric-bar${bar.warn ? ' warn' : ''}`} aria-hidden="true">
          <span style={{ width: `${Math.min(100, Math.max(0, bar.ratio * 100))}%` }} />
        </div>
      ) : null}
      {sub ? <p className="sub">{sub}</p> : null}
    </div>
  );
}

/** 로딩/에러/빈 상태를 일관되게 표시. */
export function StateBlock({
  isLoading,
  error,
  empty,
  emptyText = '표시할 데이터가 없습니다.',
}: {
  isLoading: boolean;
  error: Error | null;
  empty?: boolean;
  emptyText?: string;
}) {
  if (isLoading) {
    return (
      <p className="muted" aria-live="polite">
        불러오는 중…
      </p>
    );
  }
  if (error) {
    return (
      <p className="status-err" role="alert">
        오류: {error.message}
      </p>
    );
  }
  if (empty) {
    return <p className="muted">{emptyText}</p>;
  }
  return null;
}

/** 색상 배지(심각도 등). */
export function Badge({
  text,
  color,
  bg,
}: {
  text: string;
  color: string;
  bg: string;
}) {
  return (
    <span className="badge" style={{ color, background: bg }}>
      {text}
    </span>
  );
}

export interface BarDatum {
  label: string;
  value: number;
  display: string;
  color: string;
}

/** CSS 전용 가로 막대 차트(외부 차트 라이브러리 없음 — 정적 build 안전). */
export function BarChart({
  data,
  max,
}: {
  data: BarDatum[];
  max?: number;
}) {
  const cap = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <div role="img" aria-label="막대 차트">
      {data.map((d) => (
        <div className="bar-row" key={d.label}>
          <span className="muted" style={{ fontSize: '0.85rem' }}>
            {d.label}
          </span>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{
                width: `${Math.min(100, (d.value / cap) * 100)}%`,
                background: d.color,
              }}
            />
          </div>
          <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
            {d.display}
          </span>
        </div>
      ))}
    </div>
  );
}

/** 패널 래퍼. */
export function Panel({
  title,
  children,
  actions,
}: {
  title?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      {(title || actions) && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 12,
          }}
        >
          {title ? <h2 style={{ margin: 0, fontSize: '1.05rem' }}>{title}</h2> : <span />}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
