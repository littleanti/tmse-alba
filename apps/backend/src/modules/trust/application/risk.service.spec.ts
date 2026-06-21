import { RiskService } from './risk.service';
import { RiskActionService } from './risk-action.service';
import { RiskSignalRepository } from '../risk-signal.repository';
import type { AuditService } from '../../audit/audit.service';
import type { NotificationPort } from '../../match/ports/notification.port';
import type { FamilyNotifyPort } from '../ports/family-notify.port';
import type { AltSearchPort } from '../ports/alt-search.port';
import type { PayoutHoldPort } from '../ports/payout-hold.port';

/**
 * RiskService + RiskActionService 통합 테스트 (03_IMPL §M7.8 T5·T7·T10·T12·T13).
 * 메모리 폴백 리포(DB 없음) + 포트 스파이로 신호 생성·하드필터·집행·감사 기록을 검증한다.
 */
function makeStack() {
  const prismaStub = {
    riskSignal: {
      create: async () => {
        throw new Error('no DB');
      },
      findMany: async () => {
        throw new Error('no DB');
      },
    },
  } as any;
  const repo = new RiskSignalRepository(prismaStub);

  const auditSpy = jest.fn().mockResolvedValue(undefined);
  const audit = { record: auditSpy } as unknown as AuditService;
  const notifySpy = jest.fn().mockResolvedValue(undefined);
  const notify = { notify: notifySpy } as unknown as NotificationPort;
  const familyNotifySpy = jest.fn().mockResolvedValue(undefined);
  const family = {
    getConsent: jest.fn().mockResolvedValue({ consented: true, recipients: ['f-1', 'f-2'] }),
    notify: familyNotifySpy,
  } as unknown as FamilyNotifyPort;
  const altSpy = jest.fn().mockResolvedValue(undefined);
  const altSearch = { searchAlternates: altSpy } as unknown as AltSearchPort;
  const holdSpy = jest.fn().mockResolvedValue(undefined);
  const payout = { hold: holdSpy } as unknown as PayoutHoldPort;

  const actions = new RiskActionService(audit, notify, family, altSearch, payout);
  const risk = new RiskService(repo, actions);
  return { risk, actions, repo, family, auditSpy, notifySpy, familyNotifySpy, altSpy, holdSpy };
}

describe('RiskService.raise + auto_action 집행', () => {
  it('T5: repeated_no_show → block 신호 → hasActiveBlock=true', async () => {
    const { risk } = makeStack();
    await risk.raise({ userId: 'u-1', jobId: 'j-1', reason: 'repeated_no_show' });
    expect(await risk.hasActiveBlock('u-1', 'j-1')).toBe(true);
  });

  it('T13: 모든 집행마다 AuditEvent(risk_action) 기록', async () => {
    const { risk, auditSpy } = makeStack();
    await risk.raise({ userId: 'u-2', jobId: null, reason: 'no_show' });
    expect(auditSpy).toHaveBeenCalledWith(
      'risk_action',
      'RiskSignal',
      expect.any(String),
      expect.objectContaining({ reason: 'no_show', autoAction: 'rank_down' }),
      'u-2',
    );
  });

  it('T7: mobility_score_low(require_confirm) → needsConfirm=true, block 아님', async () => {
    const { risk } = makeStack();
    await risk.raise({ userId: 'u-3', jobId: 'j-3', reason: 'mobility_score_low' });
    expect(await risk.needsConfirm('u-3', 'j-3')).toBe(true);
    expect(await risk.hasActiveBlock('u-3', 'j-3')).toBe(false); // warn 은 하드블록 아님
  });

  it('notify_user → NotificationPort 호출(고위험 경고)', async () => {
    const { risk, notifySpy } = makeStack();
    await risk.raise({ userId: 'u-4', jobId: 'j-4', reason: 'high_risk_work_warn' });
    expect(notifySpy).toHaveBeenCalledWith(
      expect.objectContaining({ recipientId: 'u-4', template: 'risk_high_risk_work_warn' }),
    );
  });

  it('T12: notify_family → 동의 연락처 수만큼 발송', async () => {
    const { risk, familyNotifySpy } = makeStack();
    await risk.raise({ userId: 'u-5', jobId: 'j-5', reason: 'family_departure' });
    expect(familyNotifySpy).toHaveBeenCalledTimes(2); // recipients f-1,f-2
  });

  it('T12: 미동의 시 가족 알림 미발송', async () => {
    const { risk, family, familyNotifySpy } = makeStack();
    (family.getConsent as jest.Mock).mockResolvedValue({ consented: false, recipients: [] });
    await risk.raise({ userId: 'u-6', jobId: null, reason: 'family_arrival' });
    expect(familyNotifySpy).not.toHaveBeenCalled();
  });

  it('T10: no_boarding_detected → trigger_alt_search 집행', async () => {
    const { risk, altSpy } = makeStack();
    await risk.raise({ userId: 'u-7', jobId: 'j-7', reason: 'no_boarding_detected' });
    expect(altSpy).toHaveBeenCalledWith('j-7', 'u-7', 'no_boarding_detected');
  });

  it('payout_failed → hold_payout 집행', async () => {
    const { risk, holdSpy } = makeStack();
    await risk.raise({ userId: 'u-8', jobId: 'j-8', reason: 'payout_failed' });
    expect(holdSpy).toHaveBeenCalledWith('j-8', 'u-8', 'payout_failed');
  });

  it('welfare block → hasWelfareBlock=true(welfare type 한정)', async () => {
    const { risk } = makeStack();
    await risk.raise({ userId: 'u-9', jobId: null, reason: 'welfare_income_over_threshold' });
    expect(await risk.hasWelfareBlock('u-9')).toBe(true);
    // welfare 는 매칭 하드블록(attendance/mobility/safety) 대상이 아니다
    expect(await risk.hasActiveBlock('u-9', null)).toBe(false);
  });

  it('listActive: 활성 신호 최신순 반환', async () => {
    const { risk } = makeStack();
    await risk.raise({ userId: 'u-10', jobId: null, reason: 'no_show' });
    await risk.raise({ userId: 'u-10', jobId: null, reason: 'late_cancellation' });
    const active = await risk.listActive('u-10');
    expect(active.length).toBe(2);
  });
});
