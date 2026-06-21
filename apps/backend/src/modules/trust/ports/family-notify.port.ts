/**
 * FamilyNotifyPort (03_IMPL §M7.5.5, PRD §11.3) — 가족 선택 알림 발송 + 동의/연락처 조회(주입).
 * 시니어가 동의한 가족 연락처로 출발·도착·귀가·이상 알림을 발송한다.
 * 동의가 없으면(consented=false 또는 연락처 없음) 발송하지 않는다(T12).
 * 본 마일스톤은 in-memory/로그 스텁. 실 운영은 FCM/SMS 채널로 교체.
 */
export const FAMILY_NOTIFY_PORT = Symbol('FAMILY_NOTIFY_PORT');

export interface FamilyContact {
  /** 동의 여부(시니어가 가족 알림을 켰는가). */
  consented: boolean;
  /** 동의된 가족 연락처(사용자/전화 식별자). 비어 있으면 미발송. */
  recipients: string[];
}

export interface FamilyNotifyPort {
  /** 시니어의 가족 알림 동의/연락처 조회. */
  getConsent(seniorId: string): Promise<FamilyContact>;
  /** 가족 1인에게 알림 발송(template: family_departure|family_arrival|family_return_home|safety_incident). */
  notify(recipientId: string, template: string, payload: Record<string, unknown>): Promise<void>;
}
