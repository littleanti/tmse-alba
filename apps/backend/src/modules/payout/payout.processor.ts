import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PayoutRepository } from './payout.repository';
import { transition } from './payout-state-machine';
import { PAYOUT_GATEWAY, type PayoutGateway } from './ports/payout-gateway.port';
import {
  PAYOUT_ACCOUNT_PORT,
  type PayoutAccountPort,
} from './ports/payout-account.port';
import {
  PAYOUT_QUEUE_PORT,
  type PayoutQueuePort,
  type PayoutJobData,
  type PayoutJobContext,
} from './ports/payout-queue.port';
import { NOTIFICATION_PORT, type NotificationPort } from '../match/ports/notification.port';
import { InProcessEventBus } from '../../common/events/in-process-event-bus';
import { MetricsService } from '../observability/metrics.service';
import { AutomationFailureService } from '../automation/automation-failure.service';

/**
 * PayoutProcessor (03_IMPL §M6.5 processor) — 'payout-request' 큐 워커.
 * 부팅 시 큐에 핸들러를 등록한다. 잡 처리:
 * - PG(MockPayoutGateway) 호출.
 * - 성공: requested→paid, gateway_ref/paid_at 기록, audit payout.paid.
 * - 실패(retryable & 시도 남음): requested→failed→retrying, retry_count++, throw → 큐 재투입.
 * - 실패(소진 or non-retryable): →held, audit payout.held, 사용자·기관 알림.
 *
 * 멱등성: 이미 종단(paid)인 잡은 재처리하지 않는다(중복 지급 방지).
 */
@Injectable()
export class PayoutProcessor implements OnModuleInit {
  private readonly logger = new Logger(PayoutProcessor.name);

  constructor(
    private readonly payoutRepo: PayoutRepository,
    private readonly audit: AuditService,
    @Inject(PAYOUT_GATEWAY) private readonly gateway: PayoutGateway,
    @Inject(PAYOUT_ACCOUNT_PORT) private readonly accountPort: PayoutAccountPort,
    @Inject(PAYOUT_QUEUE_PORT) private readonly queue: PayoutQueuePort,
    @Inject(NOTIFICATION_PORT) private readonly notify: NotificationPort,
    private readonly bus: InProcessEventBus,
    private readonly metrics: MetricsService,
    private readonly automation: AutomationFailureService,
  ) {}

  onModuleInit(): void {
    this.queue.setHandler((data, ctx) => this.handle(data, ctx));
  }

  /** 큐 잡 1회 처리. 재시도가 필요하면 throw(큐가 재투입). */
  async handle(data: PayoutJobData, ctx: PayoutJobContext): Promise<void> {
    const p = await this.payoutRepo.findById(data.payoutId);
    if (!p) {
      this.logger.warn(`payout not found id=${data.payoutId}`);
      return;
    }
    if (p.status === 'paid') return; // 멱등: 이미 지급 완료

    // retrying 상태로 재투입된 경우 requested 로 되돌린 뒤 PG 호출(상태 머신 준수).
    if (p.status === 'retrying') {
      transition(p, 'requested');
    }

    const accountRef = (await this.accountPort.tokenFor(p.seniorId)) ?? 'unlinked';
    const r = await this.gateway.send({
      idempotencyKey: p.idempotencyKey,
      net: p.net,
      payoutAccountRef: accountRef,
    });

    if (r.ok) {
      transition(p, 'paid');
      p.paidAt = new Date();
      p.gatewayRef = r.gatewayRef ?? null;
      await this.payoutRepo.save(p);
      await this.audit.record(
        'payout.paid',
        'Payout',
        p.id,
        { idempotencyKey: p.idempotencyKey, gatewayRef: r.gatewayRef ?? null, net: p.net },
        null,
      );
      // M9: 지급률·자동화율 성공 계측 + 비동기 경로 감사용 도메인 이벤트(PAYOUT_SUCCEEDED).
      this.metrics.recordPayoutOutcome(true);
      this.metrics.recordAutomationOutcome('payout', true);
      await this.bus.publish('payout.succeeded', {
        payoutId: p.id,
        idempotencyKey: p.idempotencyKey,
      });
      return;
    }

    // 실패. requested→failed 전이는 항상 기록한다.
    transition(p, 'failed');
    p.failReason = r.failReason ?? 'gateway_failure';
    await this.audit.record(
      'payout.failed',
      'Payout',
      p.id,
      { idempotencyKey: p.idempotencyKey, failReason: p.failReason, attempt: ctx.attemptsMade + 1 },
      null,
    );

    const canRetry = (r.retryable ?? false) && ctx.attemptsMade < ctx.attempts - 1;
    if (canRetry) {
      // failed → retrying. retry_count++ 후 throw 로 재투입 유발.
      transition(p, 'retrying');
      p.retryCount += 1;
      await this.payoutRepo.save(p);
      throw new Error(p.failReason ?? 'retry');
    }

    // 재시도 소진 or non-retryable → held + 알림.
    transition(p, 'held');
    await this.payoutRepo.save(p);
    await this.audit.record(
      'payout.held',
      'Payout',
      p.id,
      { idempotencyKey: p.idempotencyKey, failReason: p.failReason, retryCount: p.retryCount },
      null,
    );
    await this.notify.notify({
      recipientId: p.seniorId,
      template: 'payout_held',
      payload: { payoutId: p.id, reason: p.failReason },
    });
    await this.notify.notify({
      recipientId: p.employerId,
      template: 'payout_held',
      payload: { payoutId: p.id, reason: p.failReason },
    });

    // M9: 지급률 실패 계측 + 자동화 실패 분류/영속화/알림 + 비동기 경로 감사 이벤트(PAYOUT_FAILED).
    // 재시도는 payout 큐가 이미 소유하므로 자동화 레이어에서는 retryable=false(중복 재시도 방지).
    this.metrics.recordPayoutOutcome(false);
    await this.automation.capture({
      type: 'payout',
      entityType: 'payout',
      entityId: p.id,
      reason: p.failReason ?? 'gateway_failure',
      detail: { idempotencyKey: p.idempotencyKey, retryCount: p.retryCount },
      idempotencyKey: p.idempotencyKey,
      retryable: false,
    });
    await this.bus.publish('payout.failed', {
      payoutId: p.id,
      idempotencyKey: p.idempotencyKey,
      failReason: p.failReason,
    });
  }
}
