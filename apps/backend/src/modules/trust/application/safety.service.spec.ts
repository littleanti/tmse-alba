import { SafetyService } from './safety.service';
import type { RiskService } from './risk.service';

/**
 * SafetyService 테스트 (03_IMPL §M7.8 T11·T12).
 * 고위험 작업 판정 → 신호 발행(warn/block), 가족 알림 단계 발행을 검증한다.
 */
function makeSafety() {
  const raiseSpy = jest.fn().mockImplementation(async (i) => ({ id: 'rs', ...i }));
  const risk = { raise: raiseSpy } as unknown as RiskService;
  return { safety: new SafetyService(risk), raiseSpy };
}

describe('SafetyService', () => {
  it('normal 작업은 신호 미발행', async () => {
    const { safety, raiseSpy } = makeSafety();
    const r = await safety.assessWork('u-1', 'j-1', {
      intensity: 'light',
      posture: 'sitting',
      loadWeight: 'none',
    });
    expect(r.level).toBe('normal');
    expect(r.signal).toBeNull();
    expect(raiseSpy).not.toHaveBeenCalled();
  });

  it('T11: warn 작업 → high_risk_work_warn 발행', async () => {
    const { safety, raiseSpy } = makeSafety();
    const r = await safety.assessWork('u-2', 'j-2', {
      intensity: 'light',
      posture: 'sitting',
      loadWeight: 'heavy',
    });
    expect(r.level).toBe('warn');
    expect(raiseSpy).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'high_risk_work_warn', userId: 'u-2', jobId: 'j-2' }),
    );
  });

  it('T11: block 작업 → high_risk_work_block 발행', async () => {
    const { safety, raiseSpy } = makeSafety();
    const r = await safety.assessWork('u-3', 'j-3', {
      intensity: 'heavy',
      posture: 'bending',
      loadWeight: 'heavy',
    });
    expect(r.level).toBe('block');
    expect(raiseSpy).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'high_risk_work_block' }),
    );
  });

  it('T12: 가족 알림 단계(출발/도착/귀가) 발행', async () => {
    const { safety, raiseSpy } = makeSafety();
    await safety.notifyFamilyStage('u-4', 'j-4', 'departure');
    await safety.notifyFamilyStage('u-4', 'j-4', 'arrival');
    await safety.notifyFamilyStage('u-4', 'j-4', 'return_home');
    expect(raiseSpy).toHaveBeenCalledWith(expect.objectContaining({ reason: 'family_departure' }));
    expect(raiseSpy).toHaveBeenCalledWith(expect.objectContaining({ reason: 'family_arrival' }));
    expect(raiseSpy).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'family_return_home' }),
    );
  });

  it('reportIncident → safety_incident', async () => {
    const { safety, raiseSpy } = makeSafety();
    await safety.reportIncident('u-5', null);
    expect(raiseSpy).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'safety_incident' }),
    );
  });
});
