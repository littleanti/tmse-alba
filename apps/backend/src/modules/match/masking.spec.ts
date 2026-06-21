import { maskKoreanName, trustBand } from './masking';

describe('masking (M4 §4.4, 순수 함수)', () => {
  describe('maskKoreanName', () => {
    it('3자: 첫·끝 노출, 가운데 O (김O자)', () => {
      expect(maskKoreanName('김영자')).toBe('김O자');
    });
    it('2자: 둘째만 O', () => {
      expect(maskKoreanName('김자')).toBe('김O');
    });
    it('1자: O', () => {
      expect(maskKoreanName('김')).toBe('O');
    });
    it('4자: 가운데 2자 마스킹', () => {
      expect(maskKoreanName('남궁영자')).toBe('남OO자');
    });
    it('null/빈값 → OOO', () => {
      expect(maskKoreanName(null)).toBe('OOO');
      expect(maskKoreanName(undefined)).toBe('OOO');
    });
  });

  describe('trustBand', () => {
    it('>=0.75 high, >=0.4 mid, 그 외 low', () => {
      expect(trustBand(0.9)).toBe('high');
      expect(trustBand(0.75)).toBe('high');
      expect(trustBand(0.7)).toBe('mid');
      expect(trustBand(0.4)).toBe('mid');
      expect(trustBand(0.2)).toBe('low');
    });
  });
});
