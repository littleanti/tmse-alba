import { hashPayload, maskPII, stableStringify } from './payload-hasher';

describe('payload-hasher (03_IMPL §M9.7.1)', () => {
  describe('T-8 결정성', () => {
    it('키 순서가 달라도 동일 해시', () => {
      const a = hashPayload({ x: 1, y: 2, z: { b: 1, a: 2 } });
      const b = hashPayload({ z: { a: 2, b: 1 }, y: 2, x: 1 });
      expect(a).toMatch(/^[0-9a-f]{64}$/);
      expect(a).toBe(b);
    });

    it('1바이트라도 다르면 해시가 달라진다', () => {
      const a = hashPayload({ amount: 90000 });
      const b = hashPayload({ amount: 90001 });
      expect(a).not.toBe(b);
    });

    it('중첩 배열/객체 키 정렬 결정성', () => {
      const s1 = stableStringify({ b: [3, { y: 1, x: 2 }], a: 1 });
      const s2 = stableStringify({ a: 1, b: [3, { x: 2, y: 1 }] });
      expect(s1).toBe(s2);
    });
  });

  describe('T-10 PII 마스킹', () => {
    it('전화/계좌/이름/좌표 평문 미노출', () => {
      const masked = maskPII({
        phone: '01012345678',
        accountNo: '1002123456789',
        name: '홍길동',
        lat: 37.566123,
        lng: 126.977889,
        keep: 'ok',
      }) as Record<string, unknown>;
      const json = JSON.stringify(masked);
      expect(json).not.toContain('1012345678');
      expect(json).not.toContain('1002123456789');
      expect(json).not.toContain('홍길동');
      expect(json).not.toContain('37.566123');
      expect(masked.keep).toBe('ok');
    });

    it('해시 입력(정규화)에도 평문 PII 가 들어가지 않는다', () => {
      // 동일 비-PII, 다른 PII → 해시 동일(마스킹이 해시 입력 전 적용됨)
      const h1 = hashPayload({ phone: '01011112222', net: 90000 });
      const h2 = hashPayload({ phone: '01033334444', net: 90000 });
      // 끝 2자리만 노출하므로 다른 전화는 다른 해시일 수 있으나, 동일 끝자리면 동일.
      const h3 = hashPayload({ phone: '01099992222', net: 90000 });
      expect(h1).toBe(h3); // 끝 2자리 '22' 동일 → 마스킹 후 동일
      expect(h1).not.toBe(h2);
    });

    it('짧은 값(<=4)은 *** 완전 마스킹', () => {
      const m = maskPII({ name: 'ab' }) as Record<string, unknown>;
      expect(m.name).toBe('***');
    });
  });
});
