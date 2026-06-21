import { expoBackoff } from './retry-queue.port';

describe('expoBackoff (03_IMPL §M9.7.4)', () => {
  it('지수 증가', () => {
    expect(expoBackoff(1, 1000)).toBe(1000);
    expect(expoBackoff(2, 1000)).toBe(2000);
    expect(expoBackoff(3, 1000)).toBe(4000);
    expect(expoBackoff(4, 1000)).toBe(8000);
  });

  it('5분 상한(cap)', () => {
    expect(expoBackoff(20, 1000)).toBe(5 * 60 * 1000);
  });

  it('attempt<=0 방어', () => {
    expect(expoBackoff(0, 1000)).toBe(1000);
  });
});
