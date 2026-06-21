/**
 * RiskSignalPort (03_IMPL §M5.6.4/§M5.6.5) — 위험 신호 발행(주입).
 * 미탑승/지연(type=mobility), 출근 검증 실패(type=attendance)를 발행한다.
 * 본 마일스톤은 로그 스텁. M7 Trust/Risk 룰엔진 구현 후 어댑터 교체.
 */
import type { RiskType } from '../enums/mobility.enums';

export const RISK_SIGNAL_PORT = Symbol('RISK_SIGNAL_PORT');

export interface RiskSignalPort {
  publish(applicationId: string, type: RiskType, reason: string): Promise<void>;
}
