import {
  classifyIntent,
  computeConfidence,
  extractSlots,
  mergeSlots,
} from './slot.patterns';
import { normalizeDialect } from './dialect.dictionary';
import { emptySlots } from './slots.types';

describe('extractSlots (M3.6 슬롯 추출, TRD §8.1 5종)', () => {
  it('데모 발화 "내일 오전 가까운 사과 작업 찾아줘" → 5슬롯 매핑', () => {
    const s = extractSlots('내일 오전 가까운 사과 작업 찾아줘');
    expect(s.dateTime.relativeDay).toBe('tomorrow');
    expect(s.dateTime.timeOfDay).toBe('morning');
    expect(s.distance.preference).toBe('near');
    expect(s.workType.crop).toBe('apple');
    // '작업' 만으로는 작업종류 미특정 — crop(apple) + near + tomorrow/morning 으로 충분히 추출
    expect(s.workType.matchedTokens).toContain('사과');
  });

  it('사투리 정규화 후 수확/사과 작업종류·작물을 추출한다', () => {
    const s = extractSlots(normalizeDialect('낼 아적에 가찹은 사과 따기 좀 찾아주이소'));
    expect(s.dateTime.relativeDay).toBe('tomorrow');
    expect(s.dateTime.timeOfDay).toBe('morning');
    expect(s.distance.preference).toBe('near');
    expect(s.workType.code).toBe('harvest');
    expect(s.workType.crop).toBe('apple');
  });

  it('저속/늘임 발화 "내~일 오 전 청소" → cleaning + morning', () => {
    const s = extractSlots(normalizeDialect('내~일 오 전 청소'));
    expect(s.workType.code).toBe('cleaning');
    expect(s.dateTime.timeOfDay).toBe('morning');
    expect(s.dateTime.relativeDay).toBe('tomorrow');
  });

  it('잡음/부분 인식 "가까운 일 찾아줘"(작업 누락) → workType.code=null', () => {
    const s = extractSlots('가까운 일 찾아줘');
    expect(s.workType.code).toBeNull();
    expect(s.distance.preference).toBe('near');
  });

  it('지급선호/작업강도 슬롯을 추출한다', () => {
    const s = extractSlots('당일 지급 계좌로 앉아서 하는 가벼운 선별');
    expect(s.payoutPreference.timing).toBe('same_day');
    expect(s.payoutPreference.method).toBe('bank_account');
    expect(s.workIntensity.posture).toBe('sitting');
    expect(s.workIntensity.noHeavyLoad).toBe(true);
    expect(s.workType.code).toBe('sorting');
  });

  it('요일/픽업 슬롯을 추출한다', () => {
    const s = extractSlots('금요일에 픽업 되는 포장');
    expect(s.dateTime.weekday).toBe('fri');
    expect(s.distance.preference).toBe('pickup_required');
    expect(s.workType.code).toBe('packing');
  });
});

describe('classifyIntent (M3.6)', () => {
  it('작업종류가 있으면 job_search', () => {
    const s = extractSlots('내일 사과 따기');
    expect(classifyIntent('내일 사과 따기', s)).toBe('job_search');
  });

  it('지급 키워드 → check_payout', () => {
    const s = emptySlots();
    expect(classifyIntent('이번 달 얼마 벌었어', s)).toBe('check_payout');
  });

  it('일정 키워드 → check_schedule', () => {
    const s = emptySlots();
    expect(classifyIntent('내일 일정 준비물 알려줘', s)).toBe('check_schedule');
  });

  it('무관한 발화 → unknown', () => {
    // '오늘' 은 시간 슬롯이지만 작업/찾기 키워드가 없어 unknown
    expect(classifyIntent('날씨 어때', emptySlots())).toBe('unknown');
  });
});

describe('computeConfidence (M3.6 임계값 0.7 경계)', () => {
  it('데모 발화는 confidence >= 0.7', () => {
    const text = normalizeDialect('낼 아적에 가찹은 사과 따기 좀 찾아주이소');
    const s = extractSlots(text);
    const c = computeConfidence(s, 'job_search');
    expect(c).toBeGreaterThanOrEqual(0.7);
  });

  it('작업 누락 부분 발화는 confidence < 0.7 (재확인 분기)', () => {
    const s = extractSlots('가까운 일 찾아줘'); // near(0.2)만 → 0.2
    const c = computeConfidence(s, 'job_search');
    expect(c).toBeLessThan(0.7);
  });

  it('unknown 의도는 0.2 하한', () => {
    expect(computeConfidence(emptySlots(), 'unknown')).toBe(0.2);
  });

  it('작업(0.4)+시간(0.3) 경계 정확히 0.7', () => {
    const s = emptySlots();
    s.workType.code = 'harvest';
    s.dateTime.relativeDay = 'tomorrow';
    expect(computeConfidence(s, 'job_search')).toBe(0.7);
  });

  it('0..1 로 클램프된다', () => {
    const s = emptySlots();
    s.workType.code = 'harvest';
    s.dateTime.relativeDay = 'tomorrow';
    s.distance.preference = 'near';
    s.workIntensity.posture = 'sitting';
    s.payoutPreference.timing = 'same_day';
    const c = computeConfidence(s, 'job_search'); // 0.4+0.3+0.2+0.05+0.05 = 1.0
    expect(c).toBeLessThanOrEqual(1);
    expect(c).toBe(1);
  });
});

describe('mergeSlots (M3.6 재확인 머지)', () => {
  it('선택값을 기존 슬롯 위에 덮어쓰고 confirmed 마커를 남긴다', () => {
    const prior = extractSlots('가까운 일 찾아줘'); // workType.code=null
    const merged = mergeSlots(prior, {
      workType: { code: 'harvest' },
      dateTime: { relativeDay: 'tomorrow' },
    });
    expect(merged.workType.code).toBe('harvest');
    expect(merged.dateTime.relativeDay).toBe('tomorrow');
    expect(merged.distance.preference).toBe('near'); // 기존값 보존
    expect(merged.workType.matchedTokens).toContain('__confirmed__');
  });

  it('prior 가 null/빈 슬롯이어도 안전하게 머지한다', () => {
    const merged = mergeSlots(emptySlots(), { workType: { code: 'cleaning' } });
    expect(merged.workType.code).toBe('cleaning');
  });

  it('지정되지 않은 슬롯은 그대로 둔다', () => {
    const prior = emptySlots();
    prior.distance.preference = 'pickup_required';
    const merged = mergeSlots(prior, { workType: { code: 'packing' } });
    expect(merged.distance.preference).toBe('pickup_required');
    expect(merged.distance.matchedTokens).not.toContain('__confirmed__');
  });
});
