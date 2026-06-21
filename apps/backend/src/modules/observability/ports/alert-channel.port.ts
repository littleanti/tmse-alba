/**
 * AlertChannelPort (03_IMPL §M9.6) — 장애 알림 채널 추상화.
 * 운영 Slack/Webhook/Email/대시보드 배너 구현을 주입한다. MVP 는 Mock(콘솔/메모리).
 *
 * 핵심 불변식(§M9.5.5): 알림 채널 "자체" 실패는 같은 알림 채널로 재전송하지 않는다(무한루프 방지).
 * 채널 외 경로(대시보드 배너/구조화 로그)로만 1회 기록한다.
 */
export const ALERT_CHANNEL_PORT = Symbol('ALERT_CHANNEL_PORT');

export type AlertSeverity = 'warn' | 'critical';

/** 채널 분류: 자체 실패 시 무한루프를 일으킬 수 있는 채널과 안전 채널을 구분한다. */
export type AlertChannelKind = 'slack' | 'webhook' | 'email' | 'dashboard_banner' | 'log';

export interface AlertMessage {
  severity: AlertSeverity;
  title: string;
  body: string;
  /** 중복 억제 키(예: 'payout:pg_timeout:2026-06-17T02'). */
  dedupeKey: string;
  /** 라우팅 대상 채널(미지정 시 severity 기본 라우팅). */
  channels?: AlertChannelKind[];
}

export interface AlertChannelPort {
  /** 알림 전송. dedupeKey 로 동일 알림 억제. */
  send(alert: AlertMessage): Promise<void>;
  /** 대시보드 배너에 누적된 알림(Risk 화면 read 모델). */
  banners(): AlertMessage[];
}
