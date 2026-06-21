/**
 * 지표/금액/라벨 표시 헬퍼 (관제 화면 공통).
 * 비율 지표는 0~1 → 퍼센트, 금액은 원(KRW) 정수, 카운트는 천단위 구분.
 */

import type { MetricKey } from './api';

/** 0~1 비율 → "82.0%" (소수 1자리). */
export function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

/** 정수 카운트 → "1,234". */
export function num(value: number): string {
  return Math.round(value).toLocaleString('ko-KR');
}

/** 금액(원) → "31,000,000원". */
export function krw(value: number): string {
  return `${Math.round(value).toLocaleString('ko-KR')}원`;
}

/** ISO 시각 → "2026-06-17 09:05" (로컬 표시). */
export function dateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

/** 핵심 지표 10종 한국어 라벨 + 카운트 여부(03_IMPL §M8.5.2). */
export const METRIC_LABELS: Record<
  MetricKey,
  { label: string; kind: 'ratio' | 'count' | 'money' }
> = {
  auto_apply_completion_rate: { label: '자동 신청 완료율', kind: 'ratio' },
  match_confirmation_rate: { label: 'AI 매칭 확정률', kind: 'ratio' },
  boarding_confirmation_rate: { label: '탑승 확인률', kind: 'ratio' },
  checkin_confirmation_rate: { label: '출근 확인률', kind: 'ratio' },
  work_completion_verification_rate: {
    label: '근무 완료 검증률',
    kind: 'ratio',
  },
  payout_success_rate: { label: '지급 성공률', kind: 'ratio' },
  no_show_rate: { label: '노쇼율', kind: 'ratio' },
  budget_execution_rate: { label: '예산 집행률', kind: 'ratio' },
  participant_count: { label: '참여자 수', kind: 'count' },
  high_risk_alert_count: { label: '고위험 알림 수', kind: 'count' },
};

/** 지표 표시값(kind 기반). */
export function formatMetric(key: MetricKey, value: number): string {
  const kind = METRIC_LABELS[key].kind;
  if (kind === 'ratio') return pct(value);
  if (kind === 'money') return krw(value);
  return num(value);
}

/** 위험 심각도 라벨/색(색맹 대응: 색상+텍스트 병기, 03_IMPL §M8.8). */
export const SEVERITY_META: Record<
  string,
  { label: string; color: string; bg: string }
> = {
  info: { label: '정보', color: '#38bdf8', bg: 'rgba(56,189,248,0.15)' },
  warn: { label: '주의', color: '#fbbf24', bg: 'rgba(251,191,36,0.15)' },
  block: { label: '차단', color: '#f87171', bg: 'rgba(248,113,113,0.18)' },
};

/** 위험 유형 한국어 라벨. */
export const RISK_TYPE_LABELS: Record<string, string> = {
  payout: '지급',
  welfare: '복지',
  safety: '안전',
  mobility: '통근',
  attendance: '출근',
};
