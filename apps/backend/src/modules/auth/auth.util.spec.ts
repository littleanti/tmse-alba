import {
  genNumericCode,
  hashOtpCode,
  normalizePhone,
  verifyOtpCode,
} from './auth.util';

describe('auth.util', () => {
  describe('normalizePhone', () => {
    it('국내 하이픈 번호를 E.164 로 정규화한다', () => {
      expect(normalizePhone('010-1234-5678')).toBe('+821012345678');
    });
    it('하이픈 없는 국내 번호를 정규화한다', () => {
      expect(normalizePhone('01012345678')).toBe('+821012345678');
    });
    it('+82 E.164 입력을 정규화한다', () => {
      expect(normalizePhone('+821012345678')).toBe('+821012345678');
    });
    it('82 국가코드 포함 입력을 정규화한다', () => {
      expect(normalizePhone('821012345678')).toBe('+821012345678');
    });
    it('형식 오류는 null', () => {
      expect(normalizePhone('123')).toBeNull();
      expect(normalizePhone('abc')).toBeNull();
      expect(normalizePhone('')).toBeNull();
      expect(normalizePhone('02-123-4567')).toBeNull(); // 유선 번호 미지원
    });
  });

  describe('genNumericCode', () => {
    it('6자리 숫자(앞자리 0 허용)를 생성한다', () => {
      for (let i = 0; i < 200; i++) {
        const code = genNumericCode(6);
        expect(code).toMatch(/^\d{6}$/);
      }
    });
  });

  describe('hashOtpCode / verifyOtpCode', () => {
    it('평문이 아닌 64자 hex 해시를 만든다', () => {
      const h = hashOtpCode('123456', 'salt-1');
      expect(h).toMatch(/^[0-9a-f]{64}$/);
      expect(h).not.toContain('123456');
    });
    it('salt 가 다르면 해시가 다르다', () => {
      expect(hashOtpCode('123456', 'a')).not.toBe(hashOtpCode('123456', 'b'));
    });
    it('verify 는 같은 코드/솔트에서만 참', () => {
      const salt = 'req-1';
      const h = hashOtpCode('000000', salt);
      expect(verifyOtpCode('000000', salt, h)).toBe(true);
      expect(verifyOtpCode('000001', salt, h)).toBe(false);
    });
  });
});
