import { Injectable, Logger } from '@nestjs/common';
import type { NotificationPort } from '../ports/notification.port';

/**
 * LogNotificationAdapter (03_IMPL §M4.9) — 실제 푸시 전 로그 Mock.
 * 발송 대상/템플릿만 구조화 로그로 남긴다. M5/M7 에서 FCM 어댑터로 교체.
 */
@Injectable()
export class LogNotificationAdapter implements NotificationPort {
  private readonly logger = new Logger(LogNotificationAdapter.name);

  async notify(input: {
    recipientId: string;
    template: string;
    payload?: Record<string, unknown>;
  }): Promise<void> {
    this.logger.log(
      `notify recipient=${input.recipientId} template=${input.template} payload=${JSON.stringify(
        input.payload ?? {},
      )}`,
    );
  }
}
