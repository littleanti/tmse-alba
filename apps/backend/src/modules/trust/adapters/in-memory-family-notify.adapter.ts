import { Injectable, Logger } from '@nestjs/common';
import type { FamilyContact, FamilyNotifyPort } from '../ports/family-notify.port';

/**
 * InMemoryFamilyNotifyAdapter (03_IMPL §M7.7, PRD §11.3) — 가족 알림 채널 전 in-memory/로그 스텁.
 * 동의/연락처는 메모리 시드(setConsent)로 주입한다(앱 동의 UI 연동 전). 미동의/연락처 없음이면 미발송.
 * 실 운영은 FCM/SMS 채널 어댑터로 교체한다.
 */
@Injectable()
export class InMemoryFamilyNotifyAdapter implements FamilyNotifyPort {
  private readonly logger = new Logger(InMemoryFamilyNotifyAdapter.name);
  private readonly consents = new Map<string, FamilyContact>();

  /** 테스트/시드용: 시니어의 가족 동의/연락처 설정. */
  setConsent(seniorId: string, contact: FamilyContact): void {
    this.consents.set(seniorId, contact);
  }

  async getConsent(seniorId: string): Promise<FamilyContact> {
    return this.consents.get(seniorId) ?? { consented: false, recipients: [] };
  }

  async notify(
    recipientId: string,
    template: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    this.logger.log(
      `family.notify recipient=${recipientId} template=${template} payload=${JSON.stringify(payload)}`,
    );
  }
}
