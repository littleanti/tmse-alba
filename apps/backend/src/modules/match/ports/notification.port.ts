/**
 * NotificationPort (03_IMPL §M4.5/§M4.9) — 알림 발송 추상화. 본 마일스톤은 로그 Mock.
 * 확정/정원 충족 등 사용자 알림을 발송한다. M5/M7 에서 실제 푸시(FCM) 어댑터로 교체.
 */
export const NOTIFICATION_PORT = Symbol('NOTIFICATION_PORT');

export interface NotificationPort {
  notify(input: {
    recipientId: string;
    template: string;
    payload?: Record<string, unknown>;
  }): Promise<void>;
}
