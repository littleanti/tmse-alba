/**
 * WelfarePort (03_IMPL §M6.4/§M6.9) — 복지 소득 위험 평가 추상화.
 * 누적 소득 + 룰 임계값으로 위험 등급을 산출하고, "자격 판정 아님" 고지와 적용 rule_version 을 동봉한다.
 * 본 마일스톤이 WelfarePort 인터페이스와 룰 테이블을 소유한다(M7 에서 심화).
 */
export const WELFARE_PORT = Symbol('WELFARE_PORT');

export type WelfareLevel = 'safe' | 'caution' | 'warn' | 'near_limit';

export interface WelfareState {
  year: number;
  ruleKey: string;
  ruleVersion: number;
  cumulativeIncome: number;
  threshold: number;
  level: WelfareLevel;
  easyMessage: string;
  disclaimer: string;
}

export interface WelfarePort {
  evaluate(seniorId: string, year: number): Promise<WelfareState>;
}
