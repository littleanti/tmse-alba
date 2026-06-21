/**
 * 하드 필터 순수 로직 (03_IMPL §M4.6) — DB 없이 단위 테스트 가능한 경계 판정.
 * 실 DB 1차 후보 SQL(거리·작업회피·시간충돌·정원)을 이 환경(DB 없음)에서 재현한다.
 * 거리 ST_DWithin → haversine 컷, tsrange && → 시간대 겹침 판정.
 */

/** HH:mm → 분(0~1439). 사전순=시간순 전제. */
export function toMinutes(hhmm: string): number {
  const h = parseInt(hhmm.slice(0, 2), 10);
  const m = parseInt(hhmm.slice(3, 5), 10);
  return h * 60 + m;
}

/**
 * 같은 날 두 시간대 [aStart,aEnd) 와 [bStart,bEnd) 의 겹침(tsrange && 대응). (T3·T4)
 * 경계 접촉(예: 07:00–12:00 과 12:00–16:00)은 겹치지 않음(반열림 구간).
 */
export function timeRangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  const as = toMinutes(aStart);
  const ae = toMinutes(aEnd);
  const bs = toMinutes(bStart);
  const be = toMinutes(bEnd);
  return as < be && bs < ae;
}

/** 거리 컷(ST_DWithin 대응): distanceM <= maxDistanceM 이면 통과. 경계 포함. (T1) */
export function withinDistance(distanceM: number, maxDistanceM: number): boolean {
  return distanceM <= maxDistanceM;
}

/** 작업 회피(SQL (b) 대응): workType 이 avoid 목록에 있으면 차단. (T5) */
export function isAvoidedWorkType(workType: string, avoidWorkTypes: string[]): boolean {
  return avoidWorkTypes.includes(workType);
}

/** 정원 여석(SQL (d) 대응): confirmed 인원 < headcount 이면 여석 있음. */
export function hasCapacity(confirmedCount: number, headcount: number): boolean {
  return confirmedCount < headcount;
}
