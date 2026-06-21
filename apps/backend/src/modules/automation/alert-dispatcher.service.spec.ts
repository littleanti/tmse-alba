import { AlertDispatcherService } from './alert-dispatcher.service';
import { MockAlertChannelAdapter } from '../observability/adapters/mock-alert-channel.adapter';
import type { AutomationFailureRow } from './automation-failure.repository';

function failure(over: Partial<AutomationFailureRow> = {}): AutomationFailureRow {
  return {
    id: 'f1',
    failureType: 'payout',
    entity: 'payout',
    entityId: 'PAY-1',
    causeKey: 'payout.pg_timeout',
    detailHash: null,
    idempotencyKey: 'APP-1:PROOF-1',
    status: 'held',
    retryCount: 0,
    maxRetry: 5,
    nextRetryAt: null,
    policyReview: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  };
}

describe('AlertDispatcherService (03_IMPL §M9.5.5/§M9.7.5)', () => {
  it('지급 실패 → critical, slack/webhook/배너 라우팅', async () => {
    const ch = new MockAlertChannelAdapter();
    const d = new AlertDispatcherService(ch);
    await d.dispatchFailure(failure());
    const banners = ch.banners();
    expect(banners).toHaveLength(1);
    expect(banners[0].severity).toBe('critical');
  });

  it('T-11 외부 알림 채널 자체 실패 → 같은 채널 재전송 안 함, 배너/로그로만 기록(무한루프 없음)', async () => {
    const ch = new MockAlertChannelAdapter();
    // slack 채널을 실패하도록 주입.
    ch.failChannel('slack');
    const sendSpy = jest.spyOn(ch, 'send');
    const d = new AlertDispatcherService(ch);

    // 무한루프 없이 정상 반환해야 한다.
    await expect(d.dispatchFailure(failure())).resolves.toBeUndefined();

    // send 는 (1) 원 전송 시도 + (2) 안전 채널 폴백 1회 = 정확히 2회. 더는 재전송하지 않는다.
    expect(sendSpy).toHaveBeenCalledTimes(2);
    // 폴백 결과로 배너가 남는다.
    expect(ch.banners().length).toBeGreaterThanOrEqual(1);
  });

  it('동일 dedupeKey 알림 억제(중복 폭주 방지)', async () => {
    const ch = new MockAlertChannelAdapter();
    const d = new AlertDispatcherService(ch);
    await d.dispatchFailure(failure());
    await d.dispatchFailure(failure()); // 같은 cause+hour → 같은 dedupeKey
    expect(ch.banners()).toHaveLength(1);
  });

  it('escalation 은 항상 critical', async () => {
    const ch = new MockAlertChannelAdapter();
    const d = new AlertDispatcherService(ch);
    await d.dispatchEscalation(failure({ status: 'escalated', retryCount: 5 }));
    expect(ch.banners()[0].severity).toBe('critical');
  });
});
