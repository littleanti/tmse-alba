/**
 * ExtractedSlots — 음성 슬롯 추출 스키마 (03_IMPL §M3.3, TRD §8.1 슬롯 5종).
 * 날짜/시간 · 작업 · 거리 · 작업강도 · 지급선호.
 * 각 슬롯은 추출 실패 시 null/false 이며, 정규화 표준값과 원문 매칭 토큰을 함께 보관한다.
 * Prisma client 에 의존하지 않는 순수 타입(리터럴 유니온)이 단일 진실원천이다.
 */

export const INTENT_TYPES = [
  'job_search',
  'check_schedule',
  'check_payout',
  'unknown',
] as const;
export type IntentType = (typeof INTENT_TYPES)[number];

export const NLU_PROVIDERS = ['rule_based', 'cloud'] as const;
export type NluProviderName = (typeof NLU_PROVIDERS)[number];

export type RelativeDay = 'today' | 'tomorrow' | 'day_after_tomorrow';
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type TimeOfDay = 'morning' | 'afternoon' | 'evening';
export type WorkTypeCode = 'harvest' | 'sorting' | 'cleaning' | 'dishwashing' | 'packing';
export type DistancePreference = 'near' | 'walkable' | 'pickup_required';
export type Posture = 'sitting' | 'standing';
export type PayoutTiming = 'same_day';
export type PayoutMethodPref = 'bank_account';

export interface DateTimeSlot {
  relativeDay: RelativeDay | null;
  weekday: Weekday | null;
  timeOfDay: TimeOfDay | null;
  matchedTokens: string[];
}

export interface WorkTypeSlot {
  code: WorkTypeCode | null;
  crop: string | null;
  matchedTokens: string[];
}

export interface DistanceSlot {
  preference: DistancePreference | null;
  matchedTokens: string[];
}

export interface WorkIntensitySlot {
  posture: Posture | null;
  noHeavyLoad: boolean;
  matchedTokens: string[];
}

export interface PayoutPreferenceSlot {
  timing: PayoutTiming | null;
  method: PayoutMethodPref | null;
  matchedTokens: string[];
}

export interface ExtractedSlots {
  dateTime: DateTimeSlot;
  workType: WorkTypeSlot;
  distance: DistanceSlot;
  workIntensity: WorkIntensitySlot;
  payoutPreference: PayoutPreferenceSlot;
}

/** 빈 슬롯(모든 필드 null/false). 재확인 머지/초기화의 기준값. */
export function emptySlots(): ExtractedSlots {
  return {
    dateTime: { relativeDay: null, weekday: null, timeOfDay: null, matchedTokens: [] },
    workType: { code: null, crop: null, matchedTokens: [] },
    distance: { preference: null, matchedTokens: [] },
    workIntensity: { posture: null, noHeavyLoad: false, matchedTokens: [] },
    payoutPreference: { timing: null, method: null, matchedTokens: [] },
  };
}
