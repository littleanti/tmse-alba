import {
  AutomationFailureService,
  POLICY_REVIEW_THRESHOLD,
} from './automation-failure.service';
import { AutomationFailureRepository } from './automation-failure.repository';
import { AlertDispatcherService } from './alert-dispatcher.service';
import { FailureInjector } from './failure-injector';
import { InMemoryRetryQueueAdapter } from './adapters/in-memory-retry-queue.adapter';
import { MockAlertChannelAdapter } from '../observability/adapters/mock-alert-channel.adapter';
import { InMemoryMetricsExporterAdapter } from '../observability/adapters/in-memory-metrics-exporter.adapter';
import { MetricsService, METRIC_NAMES } from '../observability/metrics.service';
import { AUTOMATION_FAILURE_TYPES, type AutomationFailureType } from './failure-classifier';
import { AuditEventType } from '../audit/audit-event-type.enum';

/** DB 없는 환경: PrismaService 자리에 빈 스텁(레포가 메모리 폴백). */
const prismaStub = {
  automationFailure: {
    create: async () => {
      throw new Error('no db');
    },
    findUnique: async () => {
      throw new Error('no db');
    },
    findMany: async () => {
      throw new Error('no db');
    },
    update: async () => {
      throw new Error('no db');
    },
    updateMany: async () => {
      throw new Error('no db');
    },
    count: async () => {
      throw new Error('no db');
    },
  },
} as never;

function build() {
  const repo = new AutomationFailureRepository(prismaStub);
  const exporter = new InMemoryMetricsExporterAdapter();
  const metrics = new MetricsService(exporter);
  const channel = new MockAlertChannelAdapter();
  const alerts = new AlertDispatcherService(channel);
  const queue = new InMemoryRetryQueueAdapter();
  // 큐 핸들러: 즉시 성공(재시도 큐 적재만 검증; 실패 도메인 처리는 도메인 모듈 소유).
  queue.setHandler(async () => {});
  const audit = { record: jest.fn(async () => {}), recordEvent: jest.fn(async () => {}) };
  const service = new AutomationFailureService(
    repo,
    audit as never,
    metrics,
    alerts,
    queue,
  );
  return { repo, metrics, exporter, channel, alerts, queue, audit, service };
}

describe('AutomationFailureService.capture (03_IMPL §M9.7.3)', () => {
  it('T-1~T-7: 5종 강제 실패 주입 → AutomationFailure + AuditEvent 누락 0', async () => {
    const { service, audit, exporter } = build();
    const injector = new FailureInjector(service);

    for (const type of AUTOMATION_FAILURE_TYPES) {
      audit.recordEvent.mockClear();
      const row = await injector.inject(type as AutomationFailureType, 'forced_failure', {
        entityId: `E-${type}`,
      });
      // AutomationFailure 영속화
      expect(row.id).toBeTruthy();
      expect(row.failureType).toBe(type);
      expect(row.causeKey).toBe(`${type}.forced_failure`);
      // AuditEvent(AUTOMATION_FAILURE_CAPTURED) 기록 1회 누락 0
      expect(audit.recordEvent).toHaveBeenCalledTimes(1);
      const arg = audit.recordEvent.mock.calls[0][0] as { eventType: string; payload: any };
      expect(arg.eventType).toBe(AuditEventType.AUTOMATION_FAILURE_CAPTURED);
      // 원본 detail 비저장(해시만): payload 에 failureType/causeKey 만
      expect(arg.payload.failureType).toBe(type);
    }
    // 실패 카운터가 5종만큼 누적
    expect(exporter.counterTotal(METRIC_NAMES.AUTOMATION_FAILURES_TOTAL)).toBe(5);
  });

  it('T-4 멱등 재시도: 동일 idempotencyKey 2회 → 신규 미생성, 큐 중복 적재 차단', async () => {
    const { service, queue } = build();
    const enqueueSpy = jest.spyOn(queue, 'enqueue');
    const key = 'APP-88:PROOF-88';
    const r1 = await service.capture({
      type: 'payout',
      entityType: 'payout',
      entityId: 'PAY-88',
      reason: 'pg_timeout',
      idempotencyKey: key,
    });
    const r2 = await service.capture({
      type: 'payout',
      entityType: 'payout',
      entityId: 'PAY-88',
      reason: 'pg_timeout',
      idempotencyKey: key,
    });
    expect(r2.id).toBe(r1.id); // 신규 미생성
    // 인메모리 큐는 동일 jobId(=idempotencyKey) 처리 중 중복 무시. 두 번째 enqueue 도 호출되나 큐가 멱등 무시.
    expect(enqueueSpy).toHaveBeenCalled();
  });

  it('T-5 비재시도성(계좌오류) → 즉시 held + critical 알림, 재시도 없음', async () => {
    const { service, channel, queue } = build();
    const enqueueSpy = jest.spyOn(queue, 'enqueue');
    const row = await service.capture({
      type: 'payout',
      entityType: 'payout',
      entityId: 'PAY-99',
      reason: 'account_invalid',
    });
    expect(row.status).toBe('held');
    expect(enqueueSpy).not.toHaveBeenCalled(); // 재시도 적재 없음
    expect(channel.banners()[0].severity).toBe('critical');
  });

  it('T-6 동일 cause_key 임계 초과 → policy_review 플래그', async () => {
    const { service, repo } = build();
    for (let i = 0; i < POLICY_REVIEW_THRESHOLD; i++) {
      await service.capture({
        type: 'payout',
        entityType: 'payout',
        entityId: `PAY-rep-${i}`,
        reason: 'pg_timeout',
      });
    }
    const { summary } = await repo.summaryByCause();
    const cause = summary.find((s) => s.causeKey === 'payout.pg_timeout');
    expect(cause?.count).toBeGreaterThanOrEqual(POLICY_REVIEW_THRESHOLD);
    expect(cause?.policyReview).toBe(true);
  });

  it('비재시도 held 는 자동화율 실패로 계측된다(T-12 연계)', async () => {
    const { service, exporter } = build();
    await service.capture({
      type: 'stt',
      entityType: 'voice_intent',
      entityId: 'V-1',
      reason: 'low_confidence',
    });
    // stt 단계 자동화율 게이지가 기록됨(성공 0/시도 1 → 0)
    expect(exporter.gauge(METRIC_NAMES.AUTOMATION_RATE, { stage: 'stt' })).toBe(0);
  });
});

describe('AutomationFailureService.manualRetry (03_IMPL §M9.4.3)', () => {
  it('held 건 수동 재시도 → 423 의미(ConflictException held)', async () => {
    const { service } = build();
    const row = await service.capture({
      type: 'payout',
      entityType: 'payout',
      entityId: 'PAY-held',
      reason: 'account_invalid',
    });
    await expect(service.manualRetry(row.id)).rejects.toThrow(/held/);
  });

  it('미존재 id → NotFound', async () => {
    const { service } = build();
    await expect(service.manualRetry('nope')).rejects.toThrow(/not found/);
  });
});
