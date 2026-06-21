import { computeBudget, type PayoutRow } from './budget.calc';

/** 예산 집행 분리 계산 (03_IMPL §M8.11 "예산 분리"). */
describe('computeBudget', () => {
  const rows: PayoutRow[] = [
    { status: 'paid', supportAmount: 8000, employerAmount: 2000 },
    { status: 'paid', supportAmount: 16800, employerAmount: 4200 },
    { status: 'failed', supportAmount: 5000, employerAmount: 5000 }, // 집행 제외
    { status: 'requested', supportAmount: 3000, employerAmount: 1000 }, // 집행 제외
  ];

  it('support+employer == executed, paid 만 합산', () => {
    const b = computeBudget(100_000, rows);
    expect(b.supportAmount).toBe(24800);
    expect(b.employerAmount).toBe(6200);
    expect(b.executed).toBe(31000);
    expect(b.supportAmount + b.employerAmount).toBe(b.executed);
  });

  it('executionRate == executed/total, remaining >= 0', () => {
    const b = computeBudget(100_000, rows);
    expect(b.executionRate).toBe(0.31);
    expect(b.remaining).toBe(69000);
    expect(b.remaining).toBeGreaterThanOrEqual(0);
  });

  it('배정 예산 0 → executionRate=0, 분모 0 안전 처리', () => {
    const b = computeBudget(0, rows);
    expect(b.executionRate).toBe(0);
    expect(b.executed).toBe(31000);
    expect(b.remaining).toBe(0); // max(0, 0-31000)
  });

  it('집행이 예산 초과 시 remaining 음수 방지(0)', () => {
    const b = computeBudget(10_000, rows);
    expect(b.remaining).toBe(0);
    expect(b.executionRate).toBe(3.1);
  });

  it('payout 없음 → 0 집행', () => {
    const b = computeBudget(50_000, []);
    expect(b.executed).toBe(0);
    expect(b.executionRate).toBe(0);
    expect(b.remaining).toBe(50_000);
  });
});
