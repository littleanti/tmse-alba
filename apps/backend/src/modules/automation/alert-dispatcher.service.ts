import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ALERT_CHANNEL_PORT,
  type AlertChannelKind,
  type AlertChannelPort,
  type AlertMessage,
  type AlertSeverity,
} from '../observability/ports/alert-channel.port';
import type { AutomationFailureRow } from './automation-failure.repository';

/** 장애 알림 라우팅 입력. */
export interface DispatchInput {
  kind: 'payout' | 'ext_api' | 'notify';
  severity: AlertSeverity;
  title: string;
  body: string;
  /** 중복 억제 키 베이스(시간 버킷은 dispatcher 가 추가). */
  dedupeBase: string;
}

/**
 * AlertDispatcherService (03_IMPL §M9.5.5/§M9.7.5) — 장애 알림 라우팅 + 무한루프 방지.
 *
 * 라우팅(§M9.5.5 표):
 *  - 지급 실패: Slack/Webhook + 대시보드 배너, critical.
 *  - 외부 API 실패: Slack/Webhook, warn(반복 시 critical).
 *  - 알림(FCM 등) 실패: 대시보드 배너 + 로그(알림 채널 자체 회피), warn.
 *
 * 무한루프 방지(§M9.5.5 주석): 알림 채널 자체 전송이 실패하면 "같은 알림 채널"로 재전송하지 않고,
 * 안전 채널(dashboard_banner/log)로만 1회 기록한다. 'notify' 종류는 애초에 외부 알림 채널을 쓰지 않는다.
 */
@Injectable()
export class AlertDispatcherService {
  private readonly logger = new Logger(AlertDispatcherService.name);

  constructor(
    @Inject(ALERT_CHANNEL_PORT) private readonly channel: AlertChannelPort,
  ) {}

  /** 자동화 실패 레코드 기반 알림. */
  async dispatchFailure(failure: AutomationFailureRow): Promise<void> {
    const hour = new Date().toISOString().slice(0, 13);
    if (failure.failureType === 'payout') {
      await this.dispatch({
        kind: 'payout',
        severity: 'critical',
        title: `지급 실패 (${failure.causeKey})`,
        body: `payout entity=${failure.entityId} status=${failure.status} retries=${failure.retryCount}`,
        dedupeBase: `payout:${failure.causeKey}:${hour}`,
      });
      return;
    }
    await this.dispatch({
      kind: 'ext_api',
      severity: failure.retryCount > 1 ? 'critical' : 'warn',
      title: `자동화 실패 (${failure.causeKey})`,
      body: `${failure.failureType} entity=${failure.entityId} status=${failure.status}`,
      dedupeBase: `extapi:${failure.causeKey}:${hour}`,
    });
  }

  /** 한도 초과 escalation 알림(항상 critical). */
  async dispatchEscalation(failure: AutomationFailureRow): Promise<void> {
    const hour = new Date().toISOString().slice(0, 13);
    await this.dispatch({
      kind: failure.failureType === 'payout' ? 'payout' : 'ext_api',
      severity: 'critical',
      title: `재시도 소진 escalation (${failure.causeKey})`,
      body: `${failure.failureType} entity=${failure.entityId} retries=${failure.retryCount}/${failure.maxRetry}`,
      dedupeBase: `escalate:${failure.causeKey}:${hour}`,
    });
  }

  /** 라우팅 + 무한루프 안전 전송. */
  async dispatch(input: DispatchInput): Promise<void> {
    const channels = routeChannels(input.kind, input.severity);
    const alert: AlertMessage = {
      severity: input.severity,
      title: input.title,
      body: input.body,
      dedupeKey: input.dedupeBase,
      channels,
    };
    try {
      await this.channel.send(alert);
    } catch (err) {
      // 알림 채널 "자체" 실패 → 같은 채널 재전송 금지. 안전 채널로만 1회 기록(무한루프 방지, T-11).
      this.logger.warn(
        `alert 채널 실패 — 안전 경로(banner/log)로만 기록: ${err instanceof Error ? err.message : String(err)}`,
      );
      await this.fallbackToSafeChannel(alert).catch((e) => {
        // 안전 채널마저 실패하면 더는 재전송하지 않고 로그로 종결(루프 차단).
        this.logger.error(
          `alert 안전 채널마저 실패 — 종결(재전송 없음): ${e instanceof Error ? e.message : String(e)}`,
        );
      });
    }
  }

  private async fallbackToSafeChannel(alert: AlertMessage): Promise<void> {
    const safe: AlertChannelKind[] = ['dashboard_banner', 'log'];
    await this.channel.send({ ...alert, channels: safe, dedupeKey: `${alert.dedupeKey}:fallback` });
  }
}

/** §M9.5.5 라우팅 표. */
function routeChannels(kind: DispatchInput['kind'], severity: AlertSeverity): AlertChannelKind[] {
  switch (kind) {
    case 'payout':
      return ['slack', 'webhook', 'dashboard_banner'];
    case 'ext_api':
      return severity === 'critical'
        ? ['slack', 'webhook', 'dashboard_banner']
        : ['slack', 'dashboard_banner'];
    case 'notify':
      // 알림 채널 실패는 외부 알림 채널을 쓰지 않는다(자체 회피). 배너/로그만.
      return ['dashboard_banner', 'log'];
  }
}
