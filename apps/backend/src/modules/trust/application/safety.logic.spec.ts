import { classifyWorkRisk, workRiskScore, FAMILY_NOTICE_REASON } from './safety.logic';

/**
 * 고위험 작업 판정 단위 테스트 (03_IMPL §M7.8 T11).
 * intensity/posture/loadWeight → normal/warn/block 분류 경계를 검증한다.
 */
describe('safety.logic (고위험 작업 판정)', () => {
  it('가벼운 작업 → normal', () => {
    expect(classifyWorkRisk({ intensity: 'light', posture: 'sitting', loadWeight: 'none' })).toBe(
      'normal',
    );
  });

  it('짐무게 heavy 단독 → warn 임계(3) 도달', () => {
    expect(workRiskScore({ intensity: 'light', posture: 'sitting', loadWeight: 'heavy' })).toBe(3);
    expect(classifyWorkRisk({ intensity: 'light', posture: 'sitting', loadWeight: 'heavy' })).toBe(
      'warn',
    );
  });

  it('heavy 강도 + heavy 짐 → block 임계(6) 도달', () => {
    expect(workRiskScore({ intensity: 'heavy', posture: 'sitting', loadWeight: 'heavy' })).toBe(6);
    expect(classifyWorkRisk({ intensity: 'heavy', posture: 'sitting', loadWeight: 'heavy' })).toBe(
      'block',
    );
  });

  it('중간 강도 + 굽힘 자세 → warn(1+2=3)', () => {
    expect(classifyWorkRisk({ intensity: 'medium', posture: 'bending', loadWeight: 'none' })).toBe(
      'warn',
    );
  });

  it('미상 enum 값은 위험 0 으로 흡수(normal)', () => {
    expect(classifyWorkRisk({ intensity: 'xxx', posture: 'yyy', loadWeight: 'zzz' })).toBe('normal');
  });

  it('가족 알림 단계 → reason 매핑', () => {
    expect(FAMILY_NOTICE_REASON.departure).toBe('family_departure');
    expect(FAMILY_NOTICE_REASON.arrival).toBe('family_arrival');
    expect(FAMILY_NOTICE_REASON.return_home).toBe('family_return_home');
  });
});
