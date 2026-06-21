/**
 * 음성 슬롯(VoiceIntentResponse.slots) → auto-search 조건(AutoSearchCriteria) 매핑.
 *
 * M3 음성 슬롯 enum 과 M4 백엔드 auto-search enum 의 차이를 흡수한다(00_BUILD_CONTEXT §2):
 * - 시간대: M3 'morning|afternoon|evening' → M4 'morning|afternoon|any'(evening→afternoon).
 * - 작업유형: M3 WorkTypeCode 와 M4 JOB_WORK_TYPES 는 값이 동일('harvest'…'packing').
 * - 거리/통근: M3 distance.preference('near|walkable|pickup_required')
 *     → needs_pickup(pickup_required면 true) + max_distance_m(walkable면 좁게).
 * - 짐: M3 workIntensity.noHeavyLoad → avoid_heavy_lift.
 * - 날짜: M3 relativeDay('today|tomorrow|day_after_tomorrow') → 절대 날짜 YYYY-MM-DD.
 *
 * voice_intent_id 를 함께 보내면 백엔드가 그 슬롯을 기준값으로 쓰므로,
 * 이 매핑은 클라이언트 표시/override 보조용이며 비어 있어도 동작한다.
 */

import type {
  ExtractedSlots,
  AutoSearchCriteria,
  MatchTimeWindow,
  MatchWorkType,
} from './api';

/** 'walkable' 일 때 좁히는 반경(미터). 'near' 는 백엔드 기본 컷오프에 맡긴다. */
const WALKABLE_MAX_M = 2000;

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** relativeDay → 오늘 기준 절대 날짜(YYYY-MM-DD). 없으면 undefined. */
function resolveWorkDate(
  relativeDay: ExtractedSlots['dateTime']['relativeDay'],
): string | undefined {
  const offset =
    relativeDay === 'today'
      ? 0
      : relativeDay === 'tomorrow'
        ? 1
        : relativeDay === 'day_after_tomorrow'
          ? 2
          : null;
  if (offset === null) return undefined;
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return toDateStr(d);
}

function resolveTimeWindow(
  timeOfDay: ExtractedSlots['dateTime']['timeOfDay'],
): MatchTimeWindow | undefined {
  if (timeOfDay === 'morning') return 'morning';
  // 백엔드 enum 에 evening 이 없으므로 afternoon 으로 합친다.
  if (timeOfDay === 'afternoon' || timeOfDay === 'evening') return 'afternoon';
  return undefined;
}

/** M3 음성 슬롯을 M4 auto-search 조건으로 변환한다. */
export function slotsToCriteria(slots: ExtractedSlots): AutoSearchCriteria {
  const criteria: AutoSearchCriteria = {};

  const workDate = resolveWorkDate(slots.dateTime.relativeDay);
  if (workDate) criteria.work_date = workDate;

  const tw = resolveTimeWindow(slots.dateTime.timeOfDay);
  if (tw) criteria.time_window = tw;

  if (slots.workType.code) {
    criteria.work_types = [slots.workType.code as MatchWorkType];
  }

  const pref = slots.distance.preference;
  if (pref === 'pickup_required') {
    criteria.needs_pickup = true;
  } else if (pref === 'walkable') {
    criteria.max_distance_m = WALKABLE_MAX_M;
  }

  if (slots.workIntensity.noHeavyLoad) {
    criteria.avoid_heavy_lift = true;
  }

  return criteria;
}
