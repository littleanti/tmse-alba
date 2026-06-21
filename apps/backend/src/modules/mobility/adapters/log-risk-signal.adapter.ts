import { Injectable, Logger } from '@nestjs/common';
import type { RiskSignalPort } from '../ports/risk-signal.port';
import type { RiskType } from '../enums/mobility.enums';

/**
 * LogRiskSignalAdapter (03_IMPL §M5.8) — RiskSignal 발행 전 로그 스텁.
 * 미탑승/지연(mobility)·출근 검증 실패(attendance)를 구조화 로그로 남긴다. M7 에서 교체.
 */
@Injectable()
export class LogRiskSignalAdapter implements RiskSignalPort {
  private readonly logger = new Logger(LogRiskSignalAdapter.name);

  async publish(applicationId: string, type: RiskType, reason: string): Promise<void> {
    this.logger.log(`risk.signal applicationId=${applicationId} type=${type} reason=${reason}`);
  }
}
