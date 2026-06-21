/**
 * IncomePort (03_IMPL §M6.9) — 시니어 연도 누적 소득 조회 추상화.
 * 복지 위험 평가의 입력(누적 소득)을 제공한다. 지급 원장(payout/wage_record)이 출처이나
 * Welfare 모듈이 Payout 모듈에 직접 의존하지 않도록 포트로 역전한다.
 */
export const INCOME_PORT = Symbol('INCOME_PORT');

export interface CumulativeIncome {
  year: number;
  grossSum: number;
  netSum: number;
}

export interface IncomePort {
  /** 해당 연도 시니어 누적 소득(세전 합/실지급 합). */
  cumulative(seniorId: string, year: number): Promise<CumulativeIncome>;
}
