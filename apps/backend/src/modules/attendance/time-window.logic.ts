/**
 * 시간대(time_window) 검증 신호 (03_IMPL §M5.6.3) — 순수 함수.
 * event_time 이 Job.start_time/end_time 허용 윈도우 내면 1.0, 경계 ±N분이면 선형 감쇠,
 * 완전 이탈이면 0. DB/외부 의존성 없이 단위 테스트한다(T8).
 *
 * 입력 시각은 분 단위 정수(자정 기준)로 정규화해 비교한다. check_in 은 start_time 기준,
 * check_out 은 end_time 기준 윈도우를 사용하되, 본 함수는 [windowStart, windowEnd] 범용으로 둔다.
 */

export interface TimeWindowConfig {
  graceMin: number; // 경계 ±N분 선형 감쇠 폭(기본 30분)
}

export const DEFAULT_TIME_WINDOW_CONFIG: TimeWindowConfig = {
  graceMin: 30,
};

/** 'HH:mm' → 자정 기준 분. 형식 오류 시 NaN. */
export function hhmmToMinutes(hhmm: string): number {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return NaN;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return NaN;
  return h * 60 + min;
}

/** Date → 해당 일자 자정 기준 분(로컬 아님, UTC 분: 비교는 동일 기준이면 무관). */
export function dateToMinutesOfDay(d: Date): number {
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/**
 * 윈도우 [startMin, endMin] 와 이벤트 분(eventMin)으로 time_window 신호 산출.
 * - 윈도우 내부            → 1.0
 * - 경계 밖 graceMin 이내   → 선형 감쇠 (경계에서 1.0 → grace 끝에서 0)
 * - grace 초과            → 0
 * 모든 입력은 0~1439 분 정규화 정수로 가정한다.
 */
export function timeWindowSignal(
  eventMin: number,
  startMin: number,
  endMin: number,
  cfg: TimeWindowConfig = DEFAULT_TIME_WINDOW_CONFIG,
): number {
  if (!Number.isFinite(eventMin) || !Number.isFinite(startMin) || !Number.isFinite(endMin)) {
    return 0;
  }
  if (eventMin >= startMin && eventMin <= endMin) return 1.0;

  const grace = Math.max(0, cfg.graceMin);
  if (grace === 0) return 0;

  const overshoot = eventMin < startMin ? startMin - eventMin : eventMin - endMin;
  if (overshoot >= grace) return 0;
  const decayed = 1 - overshoot / grace;
  return Math.max(0, Math.min(1, decayed));
}
