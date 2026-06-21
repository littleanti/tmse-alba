import { normalizeDialect } from './dialect.dictionary';

describe('normalizeDialect (M3.7 사투리/구어 정규화)', () => {
  it('데모 사투리 발화를 표준 토큰으로 정규화한다', () => {
    const out = normalizeDialect('낼 아적에 가찹은 사과 따기 좀 찾아주이소');
    expect(out).toContain('내일');
    expect(out).toContain('아침');
    expect(out).toContain('가까운');
    expect(out).toContain('사과');
    expect(out).toContain('따기');
    expect(out).toContain('찾아줘');
  });

  it('군더더기(거시기/머시기)를 제거한다', () => {
    const out = normalizeDialect('거시기 머시기 내일 청소 찾아줘');
    expect(out).not.toContain('거시기');
    expect(out).not.toContain('머시기');
    expect(out).toContain('내일');
    expect(out).toContain('청소');
  });

  it('저속/늘임 발화의 다중 공백과 ~ 늘임을 축약한다', () => {
    const out = normalizeDialect('내~일    오 전   청소');
    expect(out).not.toContain('~');
    expect(out).not.toMatch(/\s{2,}/);
    expect(out).toContain('내일');
  });

  it('null/공백 입력은 빈 문자열로 안전 처리한다', () => {
    expect(normalizeDialect('')).toBe('');
    expect(normalizeDialect('   ')).toBe('');
    expect(normalizeDialect(undefined as unknown as string)).toBe('');
  });

  it('가찹/낼 등 회귀 항목을 표준화한다 (회귀 보호)', () => {
    expect(normalizeDialect('가찹은')).toBe('가까운');
    expect(normalizeDialect('낼')).toBe('내일');
    expect(normalizeDialect('낼모레')).toBe('모레');
  });
});
