/**
 * 검색 조건 해석 (03_IMPL §M4.4.1) — 순수 함수.
 * 우선순위: criteria(override) > voice slot(기준값) > SeniorProfile 기본 선호.
 * 음성 슬롯(ExtractedSlots)·프로필·요청을 단일 ResolvedCriteria 로 합성한다.
 */
import type { JobWorkType } from '../../job/enums/job.enums';
import type { TimeWindow } from '../enums/match.enums';
import type { ExtractedSlots, RelativeDay } from '../../voice/nlu/slots.types';

export interface ResolvedCriteria {
  workDate: string; // YYYY-MM-DD
  timeWindow: TimeWindow;
  workTypes: JobWorkType[]; // 선호 작업(빈 배열=무관)
  maxDistanceM: number;
  needsPickup: boolean;
  avoidWorkTypes: JobWorkType[];
}

export interface CriteriaOverride {
  work_date?: string;
  time_window?: TimeWindow;
  work_types?: JobWorkType[];
  max_distance_m?: number;
  needs_pickup?: boolean;
  avoid_heavy_lift?: boolean;
}

export interface SeniorPrefDefaults {
  avoidWorkTypes: JobWorkType[];
  mobilityPreference: string; // walk|pickup_required|pickup_ok
}

export const DEFAULT_MAX_DISTANCE_M = 8_000;

/** RelativeDay → 기준일(baseDate)로부터의 YYYY-MM-DD. */
export function resolveRelativeDay(relativeDay: RelativeDay | null, baseDate: Date): string | null {
  if (!relativeDay) return null;
  const offset = relativeDay === 'today' ? 0 : relativeDay === 'tomorrow' ? 1 : 2;
  const d = new Date(baseDate.getTime());
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

/** 음성 슬롯 timeOfDay → TimeWindow(evening 은 afternoon 으로 흡수). */
function slotTimeWindow(slots: ExtractedSlots | null): TimeWindow | null {
  const t = slots?.dateTime.timeOfDay ?? null;
  if (t === 'morning') return 'morning';
  if (t === 'afternoon' || t === 'evening') return 'afternoon';
  return null;
}

/**
 * 조건 합성. baseDate 는 work_date 미지정 + 슬롯도 없을 때의 폴백 기준(오늘).
 */
export function resolveCriteria(input: {
  override?: CriteriaOverride;
  slots?: ExtractedSlots | null;
  defaults?: SeniorPrefDefaults;
  baseDate?: Date;
}): ResolvedCriteria {
  const { override = {}, slots = null, defaults, baseDate = new Date() } = input;

  const workDate =
    override.work_date ?? resolveRelativeDay(slots?.dateTime.relativeDay ?? null, baseDate) ??
    baseDate.toISOString().slice(0, 10);

  const timeWindow: TimeWindow =
    override.time_window ?? slotTimeWindow(slots) ?? 'any';

  // 선호 작업: override > 슬롯 단일 코드. (회피와는 별개)
  const slotWorkType = slots?.workType.code ?? null;
  const workTypes: JobWorkType[] =
    override.work_types ?? (slotWorkType ? [slotWorkType as JobWorkType] : []);

  const maxDistanceM = override.max_distance_m ?? DEFAULT_MAX_DISTANCE_M;

  // 픽업 필요: override > 슬롯 distance preference > 프로필 mobility preference
  const slotPickup = slots?.distance.preference === 'pickup_required';
  const profilePickup = defaults?.mobilityPreference === 'pickup_required';
  const needsPickup = override.needs_pickup ?? (slotPickup || profilePickup);

  // 회피 작업: 프로필 avoid + (avoid_heavy_lift 요청 시 무거운 작업군 표식은 M6/프로필이 관리)
  const avoidWorkTypes = [...(defaults?.avoidWorkTypes ?? [])];

  return { workDate, timeWindow, workTypes, maxDistanceM, needsPickup, avoidWorkTypes };
}
