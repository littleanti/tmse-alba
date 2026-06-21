import { Injectable, Logger } from '@nestjs/common';
import {
  type AlertChannelKind,
  type AlertChannelPort,
  type AlertMessage,
} from '../ports/alert-channel.port';

/**
 * MockAlertChannelAdapter (03_IMPL §M9.11) — 운영 채널 전 Mock.
 *
 * - slack/webhook/email 은 콘솔 로그로 모사. failOn 으로 특정 채널의 "자체 실패"를 주입할 수 있다(T-11).
 * - dashboard_banner/log 는 안전 채널(자체 실패해도 무한루프 위험 없음): 메모리/로그에만 남긴다.
 * - dedupeKey 로 동일 알림을 억제(중복 폭주 방지).
 *
 * 무한루프 방지의 책임은 호출부(AlertDispatcherService)에 있다: 알림 채널 자체 실패는
 * 같은 채널로 재전송하지 않고 안전 채널(banner/log)로만 기록한다.
 */
@Injectable()
export class MockAlertChannelAdapter implements AlertChannelPort {
  private readonly logger = new Logger(MockAlertChannelAdapter.name);
  private readonly seen = new Set<string>();
  private readonly bannerList: AlertMessage[] = [];
  private readonly failing = new Set<AlertChannelKind>();

  /** 특정 채널이 전송 시 throw 하도록 주입(테스트). */
  failChannel(kind: AlertChannelKind): void {
    this.failing.add(kind);
  }

  reset(): void {
    this.seen.clear();
    this.bannerList.length = 0;
    this.failing.clear();
  }

  async send(alert: AlertMessage): Promise<void> {
    const channels: AlertChannelKind[] = alert.channels ?? defaultRouting(alert.severity);
    for (const ch of channels) {
      const key = `${ch}:${alert.dedupeKey}`;
      if (this.seen.has(key)) continue;
      this.seen.add(key);

      if (ch === 'dashboard_banner' || ch === 'log') {
        // 안전 채널: 항상 성공(메모리/로그). 무한루프 없음.
        if (ch === 'dashboard_banner') this.bannerList.push(alert);
        this.logger.log(`[${alert.severity}] ${ch} ${alert.title}: ${alert.body}`);
        continue;
      }

      if (this.failing.has(ch)) {
        // 외부 채널 자체 실패 — 같은 채널로 재시도하지 않고 throw(호출부가 안전 경로로 우회).
        throw new Error(`alert channel '${ch}' send failed (injected)`);
      }
      this.logger.log(`[${alert.severity}] ${ch} → ${alert.title}: ${alert.body}`);
    }
  }

  banners(): AlertMessage[] {
    return [...this.bannerList];
  }
}

/** severity 기본 라우팅(채널 미지정 시). */
function defaultRouting(severity: AlertMessage['severity']): AlertChannelKind[] {
  return severity === 'critical'
    ? ['slack', 'webhook', 'dashboard_banner']
    : ['slack', 'dashboard_banner'];
}
