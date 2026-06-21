/**
 * 예산 집행 + 구인자 부담/지원금 분리 계산 순수 함수 (03_IMPL §M8.5.3).
 *
 * Payout 은 근무 완료 1건당 gross/tax/support_amount/employer_amount/net 을 보유한다(M6 소유).
 * 사업별 집행은 해당 사업에 속한 Payout 을 합산한다. 집행은 실제 지급 완료(paid) 기준.
 * support_amount / employer_amount 두 컬럼의 독립 합으로 항상 분리 표시한다.
 *
 * DB 비의존 순수 함수: 원천 Payout 행 배열 입력 → 집행 결과 출력(테스트 §M8.11 "예산 분리").
 */

/** 집행 합산에 필요한 최소 Payout 뷰(M6 PayoutRow 의 부분집합). */
export interface PayoutRow {
  status: string;
  supportAmount: number;
  employerAmount: number;
}

export interface BudgetExecution {
  total: number; // B2GProgram 배정 예산
  executed: number; // support_amount + employer_amount 합(paid 기준)
  supportAmount: number; // 기관 지원금 합 (Σ support_amount)
  employerAmount: number; // 구인자 부담 합 (Σ employer_amount)
  remaining: number; // total - executed (음수 방지: max(0, ...))
  executionRate: number; // executed / total (분모 0 안전)
}

function sum<T>(rows: T[], pick: (r: T) => number): number {
  return rows.reduce((acc, r) => acc + (pick(r) || 0), 0);
}

function round4(n: number): number {
  return +n.toFixed(4);
}

/**
 * 예산 집행 계산.
 * - 집행은 status==='paid' Payout 만 합산(실 지급 완료 기준).
 * - executed = supportAmount + employerAmount (두 합의 합과 항상 일치).
 * - remaining = max(0, total - executed) (음수 방지).
 * - executionRate = total>0 ? executed/total : 0 (배정 예산 0 안전 처리).
 */
export function computeBudget(programBudget: number, payouts: PayoutRow[]): BudgetExecution {
  const paid = payouts.filter((p) => p.status === 'paid');
  const supportAmount = sum(paid, (p) => p.supportAmount);
  const employerAmount = sum(paid, (p) => p.employerAmount);
  const executed = supportAmount + employerAmount;
  return {
    total: programBudget,
    executed,
    supportAmount,
    employerAmount,
    remaining: Math.max(0, programBudget - executed),
    executionRate: programBudget > 0 ? round4(executed / programBudget) : 0,
  };
}
