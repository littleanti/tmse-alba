import { Inject, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { NOTIFICATION_PORT, type NotificationPort } from '../../match/ports/notification.port';
import { FAMILY_NOTIFY_PORT, type FamilyNotifyPort } from '../ports/family-notify.port';
import { ALT_SEARCH_PORT, type AltSearchPort } from '../ports/alt-search.port';
import { PAYOUT_HOLD_PORT, type PayoutHoldPort } from '../ports/payout-hold.port';
import type { RiskSignalRow } from '../entities/risk-signal.entity';

/**
 * RiskActionService (03_IMPL §M7.5.3) — auto_action 집행 디스패치.
 *
 * RiskService.raise 가 신호를 만든 뒤 본 서비스로 집행을 위임한다. 점수형 액션
 * (rank_down / require_confirm / block_match / block_apply)은 "집행 시점에 별도 부작용이 없고"
 * Match/Apply 가 조회 시점에 활성 신호를 반영하는 방식이다(03_IMPL §M7.5.3 주석).
 * 부작용이 있는 액션만 실제 위임한다: notify_user / notify_family / trigger_alt_search / hold_payout.
 * 모든 집행은 AuditEvent('risk_action') 로 기록한다(T13).
 */
@Injectable()
export class RiskActionService {
  private readonly logger = new Logger(RiskActionService.name);

  constructor(
    private readonly audit: AuditService,
    @Inject(NOTIFICATION_PORT) private readonly notify: NotificationPort,
    @Inject(FAMILY_NOTIFY_PORT) private readonly family: FamilyNotifyPort,
    @Inject(ALT_SEARCH_PORT) private readonly altSearch: AltSearchPort,
    @Inject(PAYOUT_HOLD_PORT) private readonly payout: PayoutHoldPort,
  ) {}

  /** 신호의 auto_action 을 집행한다. 부작용 후 AuditEvent('risk_action') 기록. */
  async execute(signal: RiskSignalRow): Promise<void> {
    switch (signal.autoAction) {
      case 'notify_user':
        await this.notify.notify({
          recipientId: signal.userId,
          template: `risk_${signal.reason}`,
          payload: { type: signal.type, severity: signal.severity, jobId: signal.jobId },
        });
        break;
      case 'notify_family':
        await this.notifyFamily(signal);
        break;
      case 'trigger_alt_search':
        await this.altSearch.searchAlternates(signal.jobId, signal.userId, signal.reason);
        break;
      case 'hold_payout':
        await this.payout.hold(signal.jobId, signal.userId, signal.reason);
        break;
      // 점수형/플래그형: Match/Apply 조회 시점 반영(집행 시점 부작용 없음).
      case 'rank_down':
      case 'require_confirm':
      case 'block_match':
      case 'block_apply':
      case 'none':
      default:
        break;
    }

    await this.audit.record(
      'risk_action',
      'RiskSignal',
      signal.id,
      {
        userId: signal.userId,
        jobId: signal.jobId,
        type: signal.type,
        severity: signal.severity,
        reason: signal.reason,
        autoAction: signal.autoAction,
        ruleVersion: signal.ruleVersion,
      },
      signal.userId,
    );
  }

  /**
   * 가족 선택 알림(출발/도착/귀가/이상). 시니어 동의·연락처가 있을 때만 발송한다(T12).
   * @returns 실제 발송한 연락처 수(0 = 미동의/연락처 없음).
   */
  async notifyFamily(signal: RiskSignalRow): Promise<number> {
    const consent = await this.family.getConsent(signal.userId);
    if (!consent.consented || consent.recipients.length === 0) {
      this.logger.log(`family.notify skipped(미동의) userId=${signal.userId} reason=${signal.reason}`);
      return 0;
    }
    for (const r of consent.recipients) {
      await this.family.notify(r, signal.reason, {
        seniorId: signal.userId,
        jobId: signal.jobId,
        type: signal.type,
      });
    }
    return consent.recipients.length;
  }
}
