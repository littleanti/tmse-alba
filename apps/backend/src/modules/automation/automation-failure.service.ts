import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AuditEventType } from '../audit/audit-event-type.enum';
import { hashPayload } from '../audit/hash/payload-hasher';
import { MetricsService } from '../observability/metrics.service';
import {
  AutomationFailureRepository,
  type AutomationFailureRow,
} from './automation-failure.repository';
import { AlertDispatcherService } from './alert-dispatcher.service';
import {
  RETRY_QUEUE_PORT,
  type RetryQueuePort,
  expoBackoff,
} from './ports/retry-queue.port';
import {
  isAlertable,
  isRetryableCause,
  normalizeCauseKey,
  type AutomationFailureType,
} from './failure-classifier';

/** 동일 cause_key N회 초과 시 정책값 조정 후보 플래그 임계(03_IMPL §M9.7.3). */
export const POLICY_REVIEW_THRESHOLD = 5;

/** 자동화 실패 입력 (03_IMPL §M9.6 AutomationFailureInput). */
export interface AutomationFailureInput {
  type: AutomationFailureType;
  entityType: string;
  entityId: string;
  /** 원본 사유 텍스트(예: 'PG timeout'). normalizeCauseKey 로 'type.reason' 정규화된다. */
  reason: string;
  detail?: Record<string, unknown>;
  idempotencyKey?: string;
  /** 명시 재시도 가능 여부(미지정 시 cause_key 로 추론). */
  retryable?: boolean;
  correlationId?: string | null;
}

/**
 * AutomationFailureService (03_IMPL §M9.5/§M9.7.3) — 자동화 실패 단일 처리 경로.
 *
 * capture(input):
 *  1) cause_key 정규화 → 영속화(멱등 upsert) + AuditEvent(AUTOMATION_FAILURE_CAPTURED) + 실패 카운터.
 *  2) 재시도 가능 + 한도 미만이면 멱등 재시도 큐 적재 / 한도 초과면 escalate + critical 알림.
 *  3) 동일 cause_key 임계 초과 시 policy_review 플래그(대시보드 '정책값 조정 후보').
 *  4) 지급/외부API/알림 실패는 장애 알림 디스패치.
 *
 * 모든 단계는 실패를 흡수하되, 영속화·감사 기록 자체는 누락 0 을 목표로 한다(동기/비동기 양 경로 공통).
 */
@Injectable()
export class AutomationFailureService {
  private readonly logger = new Logger(AutomationFailureService.name);

  constructor(
    private readonly repo: AutomationFailureRepository,
    private readonly audit: AuditService,
    private readonly metrics: MetricsService,
    private readonly alerts: AlertDispatcherService,
    @Inject(RETRY_QUEUE_PORT) private readonly queue: RetryQueuePort,
  ) {}

  async capture(input: AutomationFailureInput): Promise<AutomationFailureRow> {
    const causeKey = normalizeCauseKey(input.type, input.reason);
    const detailHash = input.detail ? hashPayload(input.detail) : null;

    // 1) 영속화(멱등) + 감사 + 실패 카운터.
    const failure = await this.repo.upsertByIdempotency({
      failureType: input.type,
      entity: input.entityType,
      entityId: input.entityId,
      causeKey,
      detailHash,
      idempotencyKey: input.idempotencyKey ?? null,
    });

    await this.audit.recordEvent({
      actorType: 'system',
      eventType: AuditEventType.AUTOMATION_FAILURE_CAPTURED,
      entityType: input.entityType,
      entityId: input.entityId,
      payload: { failureType: input.type, causeKey, detailHash }, // 원본 detail 은 해시만
      correlationId: input.correlationId ?? null,
    });

    this.metrics.recordAutomationFailure(input.type, causeKey);
    this.metrics.recordAutomationOutcome(input.type, false);

    // 2) 재시도/한도 처리.
    const retryable = input.retryable ?? isRetryableCause(causeKey);
    if (!retryable) {
      // 비재시도성(계좌오류 등) → 즉시 held + critical 알림(T-5).
      await this.repo.update(failure.id, { status: 'held' });
      failure.status = 'held';
      await this.alerts.dispatchFailure(failure);
    } else if (failure.retryCount < failure.maxRetry) {
      await this.enqueueRetry(failure, input);
    } else {
      await this.repo.update(failure.id, { status: 'escalated' });
      failure.status = 'escalated';
      await this.alerts.dispatchEscalation(failure);
    }

    // 3) 원인 집계 → 반복 시 정책값 조정 후보.
    const count = await this.repo.countByCause(causeKey);
    if (count >= POLICY_REVIEW_THRESHOLD && !failure.policyReview) {
      await this.repo.flagPolicyReview(causeKey);
      failure.policyReview = true;
    }

    // 4) 지급/외부API/알림 실패 장애 알림(비재시도 held 는 위에서 이미 알림).
    if (retryable && isAlertable(input.type, causeKey)) {
      await this.alerts.dispatchFailure(failure);
    }

    // 백로그 지표 갱신.
    this.metrics.setRetryBacklog(`retry:${input.type}`, this.queue.backlog());
    return failure;
  }

  /** 멱등 재시도 큐 적재 + retrying 상태 전이. */
  private async enqueueRetry(
    failure: AutomationFailureRow,
    input: AutomationFailureInput,
  ): Promise<void> {
    const idem = input.idempotencyKey ?? `${input.entityType}:${input.entityId}`;
    const nextAttempt = failure.retryCount + 1;
    await this.repo.update(failure.id, {
      status: 'retrying',
      nextRetryAt: new Date(Date.now() + expoBackoff(nextAttempt)),
    });
    failure.status = 'retrying';
    await this.queue.enqueue(
      { type: input.type, payload: { failureId: failure.id, ...(input.detail ?? {}) } },
      { idempotencyKey: idem, attempts: failure.maxRetry, backoffMs: 0 },
    );
  }

  /** 수동 재시도 트리거 (03_IMPL §M9.4.3 POST /failures/{id}/retry). */
  async manualRetry(id: string): Promise<{ id: string; status: string; idempotencyKey: string | null }> {
    const failure = await this.repo.findById(id);
    if (!failure) throw new NotFoundException('automation failure not found');
    if (failure.status === 'resolved') throw new ConflictException('already resolved');
    if (failure.status === 'held') {
      // 423 Locked — 법무/지급 게이트로 잠김.
      throw new ConflictException('held — locked by gate');
    }
    await this.repo.update(id, {
      status: 'retrying',
      retryCount: failure.retryCount + 1,
    });
    const idem = failure.idempotencyKey ?? `${failure.entity}:${failure.entityId}`;
    await this.queue.enqueue(
      { type: failure.failureType, payload: { failureId: failure.id } },
      { idempotencyKey: idem, attempts: failure.maxRetry, backoffMs: 0 },
    );
    return { id, status: 'retrying', idempotencyKey: failure.idempotencyKey };
  }
}
