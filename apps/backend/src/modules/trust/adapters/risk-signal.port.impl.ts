import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import type { RiskSignalPort } from '../../mobility/ports/risk-signal.port';
import type { RiskType } from '../../mobility/enums/mobility.enums';
import { RiskService } from '../application/risk.service';

/**
 * RiskSignalPortImpl (03_IMPL §M7.5.2/§M7.5.5) — M5 RiskSignalPort 스텁(LogRiskSignalAdapter) 실구현 교체.
 *
 * M5 Attendance(출근 검증 실패)·Mobility(미탑승/지연)가 (applicationId, type, reason) 으로 호출한다.
 * 본 어댑터는 Application 에서 userId/jobId 를 해석한 뒤 RiskService.raise 로 실제 위험 신호를 만든다
 * (reason → RISK_RULES 매핑으로 severity/auto_action 결정 + auto_action 집행). M5 본문은 수정하지 않는다.
 *
 * reason 정규화: M5 의 'rejected_or_no_show' → 'no_show'(attendance), 'no_boarding' → 'no_boarding_detected'(mobility).
 * Application 해석 실패(DB 없음 등)는 흡수하고 신호 생성을 건너뛴다(부팅/요청 비파손).
 */
@Injectable()
export class RiskSignalPortImpl implements RiskSignalPort {
  private readonly logger = new Logger(RiskSignalPortImpl.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly risk: RiskService,
  ) {}

  async publish(applicationId: string, type: RiskType, reason: string): Promise<void> {
    const ids = await this.resolveIds(applicationId);
    if (!ids) {
      this.logger.warn(
        `risk.signal 해석 실패(흡수): applicationId=${applicationId} type=${type} reason=${reason}`,
      );
      return;
    }
    await this.risk.raise({
      userId: ids.userId,
      jobId: ids.jobId,
      reason: normalizeReason(type, reason),
      detail: { applicationId, source: 'm5', m5Type: type, m5Reason: reason },
    });
  }

  /** Application → (seniorId=userId, jobId). DB 없으면 null. */
  private async resolveIds(
    applicationId: string,
  ): Promise<{ userId: string; jobId: string | null } | null> {
    try {
      const app = await this.prisma.application.findUnique({
        where: { id: applicationId },
        select: { seniorId: true, jobId: true },
      });
      if (!app) return null;
      return { userId: app.seniorId, jobId: app.jobId ?? null };
    } catch (err) {
      this.logger.debug(
        `application 조회 실패: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }
}

/** M5 reason/type → M7 RISK_RULES 규칙 키 정규화. */
function normalizeReason(type: RiskType, reason: string): string {
  if (type === 'attendance' && reason === 'rejected_or_no_show') return 'no_show';
  if (type === 'mobility' && (reason === 'no_boarding' || reason === 'delay')) {
    return 'no_boarding_detected';
  }
  return reason;
}
