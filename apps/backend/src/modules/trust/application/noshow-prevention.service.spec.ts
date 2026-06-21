import { NoshowPreventionService } from './noshow-prevention.service';
import { InMemoryReminderQueueAdapter } from '../adapters/in-memory-reminder-queue.adapter';
import type { RiskService } from './risk.service';

/**
 * NoshowPreventionService 테스트 (03_IMPL §M7.8 T9·T10).
 * D-1/D-0 알림 잡 등록 + 미탑승 대체 탐색 트리거를 검증한다.
 */
describe('NoshowPreventionService', () => {
  it('T9: application.confirmed → D-1/D-0 reminder 잡 2건 등록', async () => {
    const queue = new InMemoryReminderQueueAdapter();
    const riskSpy = jest.fn().mockResolvedValue({});
    const risk = { raise: riskSpy } as unknown as RiskService;
    const svc = new NoshowPreventionService(risk, queue);

    const startAt = new Date(Date.now() + 5 * 24 * 3600 * 1000); // 5일 후
    await svc.onConfirmed({ applicationId: 'a-1', userId: 'u-1', jobId: 'j-1', startAt });

    const jobs = await queue.jobs();
    expect(jobs.length).toBe(2);
    expect(jobs.map((j) => j.kind).sort()).toEqual(['D-0', 'D-1']);
    // D-0(시작 2h 전)가 D-1(전날 18:00)보다 늦게 실행
    const d0 = jobs.find((j) => j.kind === 'D-0')!;
    const d1 = jobs.find((j) => j.kind === 'D-1')!;
    expect(d0.runAt).toBeGreaterThan(d1.runAt);
  });

  it('동일 신청 재확정 시 (appId,kind) 멱등 → 여전히 2건', async () => {
    const queue = new InMemoryReminderQueueAdapter();
    const risk = { raise: jest.fn() } as unknown as RiskService;
    const svc = new NoshowPreventionService(risk, queue);
    const startAt = new Date(Date.now() + 3 * 24 * 3600 * 1000);
    await svc.onConfirmed({ applicationId: 'a-2', userId: 'u-2', jobId: 'j-2', startAt });
    await svc.onConfirmed({ applicationId: 'a-2', userId: 'u-2', jobId: 'j-2', startAt });
    expect((await queue.jobs()).length).toBe(2);
  });

  it('T10: onBoardingTimeout → no_boarding_detected 신호 raise', async () => {
    const queue = new InMemoryReminderQueueAdapter();
    const riskSpy = jest.fn().mockResolvedValue({});
    const risk = { raise: riskSpy } as unknown as RiskService;
    const svc = new NoshowPreventionService(risk, queue);
    await svc.onBoardingTimeout('u-3', 'j-3');
    expect(riskSpy).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u-3', jobId: 'j-3', reason: 'no_boarding_detected' }),
    );
  });
});
