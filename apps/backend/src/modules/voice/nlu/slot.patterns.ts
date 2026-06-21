/**
 * 규칙기반 슬롯 추출/분류/신뢰도 (03_IMPL §M3.6, TRD §8.1 parseVoice).
 * 모두 순수 함수 — Prisma/Nest 의존 없이 단위 테스트 가능하다.
 * 슬롯 스키마/재확인 계약은 Provider(규칙기반↔클라우드) 교체와 무관하게 고정한다.
 */
import type { NluContext } from './nlu.provider';
import {
  emptySlots,
  type ExtractedSlots,
  type IntentType,
  type Weekday,
  type WorkTypeCode,
} from './slots.types';

const WORK_TYPE_DICT: ReadonlyArray<readonly [string, WorkTypeCode]> = [
  ['수확', 'harvest'],
  ['따기', 'harvest'],
  ['딸', 'harvest'],
  ['선별', 'sorting'],
  ['고르', 'sorting'],
  ['청소', 'cleaning'],
  ['설거지', 'dishwashing'],
  ['포장', 'packing'],
  ['담기', 'packing'],
];

const CROP_DICT: ReadonlyArray<readonly [string, string]> = [
  ['사과', 'apple'],
  ['배', 'pear'],
  ['감', 'persimmon'],
  ['고추', 'pepper'],
];

const WEEKDAY_DICT: ReadonlyArray<readonly [RegExp, Weekday]> = [
  [/월요일|월욜/, 'mon'],
  [/화요일|화욜/, 'tue'],
  [/수요일|수욜/, 'wed'],
  [/목요일|목욜/, 'thu'],
  [/금요일|금욜/, 'fri'],
  [/토요일|토욜/, 'sat'],
  [/일요일|일욜/, 'sun'],
];

/**
 * 저속/늘임 발화 보정: 한글 글자 사이 공백("오 전" → "오전")을 제거한 조밀 텍스트.
 * 원문 text 와 조밀 dense 를 모두 검사해 토큰 사이 공백에 견디게 한다.
 */
function densify(text: string): string {
  return text.replace(/(?<=[가-힣])\s+(?=[가-힣])/g, '');
}

function collectTokens(text: string, dense: string, candidates: readonly string[]): string[] {
  const found: string[] = [];
  for (const c of candidates) {
    if ((text.includes(c) || dense.includes(c)) && !found.includes(c)) found.push(c);
  }
  return found;
}

function extractWeekday(dense: string): Weekday | null {
  for (const [re, code] of WEEKDAY_DICT) {
    if (re.test(dense)) return code;
  }
  return null;
}

export function extractSlots(text: string, _ctx?: NluContext): ExtractedSlots {
  const dense = densify(text);
  const test = (re: RegExp): boolean => re.test(text) || re.test(dense);

  const relativeDay =
    test(/오늘/) ? 'today' :
    test(/모레/) ? 'day_after_tomorrow' :
    test(/내일/) ? 'tomorrow' :
    null;

  const timeOfDay =
    test(/오전|아침/) ? 'morning' :
    test(/오후|점심|낮/) ? 'afternoon' :
    test(/저녁|밤/) ? 'evening' :
    null;

  const workEntry = WORK_TYPE_DICT.find(([k]) => dense.includes(k));
  const cropEntry = CROP_DICT.find(([k]) => dense.includes(k));

  const distance =
    test(/픽업|태워|차로|차편/) ? 'pickup_required' :
    test(/걸어|도보/) ? 'walkable' :
    test(/가까운|근처|동네/) ? 'near' :
    null;

  const posture = test(/앉아/) ? 'sitting' : test(/서서/) ? 'standing' : null;
  const noHeavyLoad = test(/무거운\s*짐\s*없|가벼운|짐\s*없/);

  return {
    dateTime: {
      relativeDay,
      weekday: extractWeekday(dense),
      timeOfDay,
      matchedTokens: collectTokens(text, dense, [
        '오늘', '내일', '모레', '오전', '오후', '아침', '저녁', '점심', '낮', '밤',
      ]),
    },
    workType: {
      code: workEntry?.[1] ?? null,
      crop: cropEntry?.[1] ?? null,
      matchedTokens: collectTokens(text, dense, [
        ...WORK_TYPE_DICT.map(([k]) => k),
        ...CROP_DICT.map(([k]) => k),
      ]),
    },
    distance: {
      preference: distance,
      matchedTokens: collectTokens(text, dense, [
        '가까운', '근처', '동네', '걸어', '도보', '픽업', '태워',
      ]),
    },
    workIntensity: {
      posture,
      noHeavyLoad,
      matchedTokens: collectTokens(text, dense, ['앉아', '서서', '무거운', '가벼운']),
    },
    payoutPreference: {
      timing: test(/당일\s*지급|당일지급|바로\s*돈|그날\s*돈/) ? 'same_day' : null,
      method: test(/계좌|통장/) ? 'bank_account' : null,
      matchedTokens: collectTokens(text, dense, ['당일', '계좌', '통장']),
    },
  };
}

export function classifyIntent(text: string, s: ExtractedSlots): IntentType {
  const dense = densify(text);
  const test = (re: RegExp): boolean => re.test(text) || re.test(dense);

  if (test(/지급|돈|얼마|소득|벌었|입금/)) return 'check_payout';
  if (test(/일정|언제\s*가|어디\s*가|준비물|몇\s*시/)) return 'check_schedule';
  if (s.workType.code || test(/일\b|알바|작업|찾아|구해/)) return 'job_search';
  return 'unknown';
}

/**
 * 신뢰도 = 채워진 핵심 슬롯 비율 가중 합(작업/시간/거리에 가중).
 * unknown 의도는 0.2 하한. 0..1 로 클램프하고 소수 3자리로 고정한다.
 */
export function computeConfidence(s: ExtractedSlots, intent: IntentType): number {
  if (intent === 'unknown') return 0.2;
  let score = 0;
  if (s.workType.code) score += 0.4;
  if (s.dateTime.relativeDay || s.dateTime.weekday || s.dateTime.timeOfDay) score += 0.3;
  if (s.distance.preference) score += 0.2;
  if (s.workIntensity.posture || s.workIntensity.noHeavyLoad) score += 0.05;
  if (s.payoutPreference.timing || s.payoutPreference.method) score += 0.05;
  return Math.min(1, Number(score.toFixed(3)));
}

/**
 * 재확인 머지 (03_IMPL §M3.6 mergeSlots).
 * 사용자가 큰 글씨 선택지로 고른 부분 슬롯값을 기존 슬롯 위에 덮어쓴다.
 * resolved 는 슬롯/하위필드만 부분 지정 가능(예: { workType: { code }, dateTime: { relativeDay } }).
 * 지정된 필드는 표준값을 갱신하고, 갱신된 슬롯의 matchedTokens 에 '__confirmed__' 마커를 남긴다.
 */
export type ResolvedSlots = {
  dateTime?: Partial<Pick<ExtractedSlots['dateTime'], 'relativeDay' | 'weekday' | 'timeOfDay'>>;
  workType?: Partial<Pick<ExtractedSlots['workType'], 'code' | 'crop'>>;
  distance?: Partial<Pick<ExtractedSlots['distance'], 'preference'>>;
  workIntensity?: Partial<Pick<ExtractedSlots['workIntensity'], 'posture' | 'noHeavyLoad'>>;
  payoutPreference?: Partial<Pick<ExtractedSlots['payoutPreference'], 'timing' | 'method'>>;
};

const CONFIRMED_MARKER = '__confirmed__';

export function mergeSlots(prior: ExtractedSlots, resolved: ResolvedSlots): ExtractedSlots {
  const base: ExtractedSlots = prior ?? emptySlots();
  const merged: ExtractedSlots = {
    dateTime: { ...base.dateTime },
    workType: { ...base.workType },
    distance: { ...base.distance },
    workIntensity: { ...base.workIntensity },
    payoutPreference: { ...base.payoutPreference },
  };

  for (const key of Object.keys(resolved) as (keyof ResolvedSlots)[]) {
    const patch = resolved[key];
    if (!patch || typeof patch !== 'object') continue;
    const target = merged[key] as unknown as Record<string, unknown>;
    for (const [field, value] of Object.entries(patch)) {
      if (value !== undefined) target[field] = value;
    }
    const tokens = target.matchedTokens as string[] | undefined;
    if (Array.isArray(tokens) && !tokens.includes(CONFIRMED_MARKER)) {
      tokens.push(CONFIRMED_MARKER);
    }
  }
  return merged;
}
