import { RuleBasedNluProvider } from './rule-based-nlu.provider';
import type { NluContext, NluProvider } from './nlu.provider';
import { normalizeDialect } from './dialect.dictionary';

const CTX: NluContext = {
  homeLat: null,
  homeLng: null,
  preferredTimeWindows: [],
  avoidWorkTypes: [],
};

describe('RuleBasedNluProvider (NluProvider 포트 계약)', () => {
  const provider: NluProvider = new RuleBasedNluProvider();

  it('NluProvider 인터페이스를 만족한다(parse 시그니처)', async () => {
    const result = await provider.parse('내일 사과 따기 찾아줘', CTX);
    expect(result).toHaveProperty('intentType');
    expect(result).toHaveProperty('slots');
    expect(result).toHaveProperty('confidence');
    expect(result.provider).toBe('rule_based');
  });

  it('데모 발화는 job_search + confidence >= 0.7', async () => {
    const r = await provider.parse(normalizeDialect('낼 아적에 가찹은 사과 따기 찾아주이소'), CTX);
    expect(r.intentType).toBe('job_search');
    expect(r.confidence).toBeGreaterThanOrEqual(0.7);
    expect(r.slots.workType.code).toBe('harvest');
  });

  it('미인식 발화는 unknown + confidence <= 0.2', async () => {
    const r = await provider.parse('날씨 어때', CTX);
    expect(r.intentType).toBe('unknown');
    expect(r.confidence).toBeLessThanOrEqual(0.2);
  });

  it('Provider 교체 가능성: 동일 인터페이스를 구현한 다른 Provider 와 호환된다', async () => {
    // Cloud NLU 를 모사한 대체 구현 — 같은 NluProvider 계약을 따른다.
    const fakeCloud: NluProvider = {
      async parse(text, _ctx) {
        return {
          intentType: 'job_search',
          slots: (await provider.parse(text, _ctx)).slots,
          confidence: 0.95,
          provider: 'cloud',
        };
      },
    };
    const r = await fakeCloud.parse('내일 사과 따기', CTX);
    expect(r.provider).toBe('cloud');
    expect(r.confidence).toBe(0.95);
    // 슬롯 스키마는 Provider 교체와 무관하게 동일 형태
    expect(r.slots).toHaveProperty('dateTime');
    expect(r.slots).toHaveProperty('workType');
    expect(r.slots).toHaveProperty('distance');
    expect(r.slots).toHaveProperty('workIntensity');
    expect(r.slots).toHaveProperty('payoutPreference');
  });
});
