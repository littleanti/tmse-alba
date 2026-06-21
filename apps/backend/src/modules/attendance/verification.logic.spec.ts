import {
  computeVerification,
  DEFAULT_VERIFICATION_CONFIG,
  type VerificationConfig,
} from './verification.logic';

describe('computeVerification (M5 §8.4, 순수 함수)', () => {
  const cfg = DEFAULT_VERIFICATION_CONFIG;

  it('가중치 합 = 1.0', () => {
    const w = cfg.weights;
    expect(w.qrNfc + w.geofence + w.timeWindow + w.employerConfirm).toBeCloseTo(1.0, 6);
  });

  it('T1: qr=1,geo=1,time=1,confirm=1 → 1.0 → verified', () => {
    const r = computeVerification(
      { qrNfc: 1, geofence: 1, timeWindow: 1, employerConfirm: 1 },
      cfg,
    );
    expect(r.score).toBeCloseTo(1.0, 3);
    expect(r.status).toBe('verified');
  });

  it('T2: qr=1,geo=1,time=1,confirm=0 → 0.80 → verified', () => {
    const r = computeVerification(
      { qrNfc: 1, geofence: 1, timeWindow: 1, employerConfirm: 0 },
      cfg,
    );
    expect(r.score).toBeCloseTo(0.8, 3);
    expect(r.status).toBe('verified');
  });

  it('T3: qr=0,geo=1,time=1,confirm=1 → 0.65 → pending_auto_retry', () => {
    const r = computeVerification(
      { qrNfc: 0, geofence: 1, timeWindow: 1, employerConfirm: 1 },
      cfg,
    );
    expect(r.score).toBeCloseTo(0.65, 3);
    expect(r.status).toBe('pending_auto_retry');
  });

  it('T4: qr=0,geo=0.5(경계),time=1,confirm=0 → 0.325 → rejected_or_no_show', () => {
    const r = computeVerification(
      { qrNfc: 0, geofence: 0.5, timeWindow: 1, employerConfirm: 0 },
      cfg,
    );
    expect(r.score).toBeCloseTo(0.325, 3);
    expect(r.status).toBe('rejected_or_no_show');
  });

  describe('T5: 임계 경계 포함 분기', () => {
    it('정확히 0.75 → verified (>= 포함)', () => {
      // geofence=1(0.25) + timeWindow=1(0.20) + qrNfc=( (0.75-0.45)/0.35 )*0.35 = 0.30 → 합 0.75
      const r = computeVerification(
        { qrNfc: 0.3 / 0.35, geofence: 1, timeWindow: 1, employerConfirm: 0 },
        cfg,
      );
      expect(r.score).toBeCloseTo(0.75, 3);
      expect(r.status).toBe('verified');
    });

    it('정확히 0.45 → pending_auto_retry (>= 포함)', () => {
      // timeWindow=1(0.20) + employerConfirm=1(0.20) + geofence=(0.05/0.25) → 합 0.45
      const r = computeVerification(
        { qrNfc: 0, geofence: 0.05 / 0.25, timeWindow: 1, employerConfirm: 1 },
        cfg,
      );
      expect(r.score).toBeCloseTo(0.45, 3);
      expect(r.status).toBe('pending_auto_retry');
    });

    it('0.45 직전(0.449) → rejected_or_no_show', () => {
      const r = computeVerification(
        { qrNfc: 0, geofence: 0, timeWindow: 1, employerConfirm: 1 },
        { ...cfg, weights: { ...cfg.weights, timeWindow: 0.2, employerConfirm: 0.249 } },
      );
      expect(r.score).toBeLessThan(0.45);
      expect(r.status).toBe('rejected_or_no_show');
    });
  });

  it('clamp: 음수/초과 신호는 [0,1] 로 자른다', () => {
    const r = computeVerification(
      { qrNfc: 5, geofence: -1, timeWindow: 2, employerConfirm: 0.5 },
      cfg,
    );
    // qr=1*0.35 + geo=0 + time=1*0.20 + confirm=0.5*0.20 = 0.65
    expect(r.score).toBeCloseTo(0.65, 3);
  });

  it('NaN 신호는 0 으로 처리(점수 깨짐 방지)', () => {
    const r = computeVerification(
      { qrNfc: NaN, geofence: 1, timeWindow: 1, employerConfirm: 1 },
      cfg,
    );
    expect(Number.isFinite(r.score)).toBe(true);
    expect(r.score).toBeCloseTo(0.65, 3);
  });

  describe('가중치 주입(설정 분리, 코드 상수 금지 검증)', () => {
    it('주입한 가중치로 점수가 달라진다', () => {
      const customCfg: VerificationConfig = {
        weights: { qrNfc: 0.7, geofence: 0.1, timeWindow: 0.1, employerConfirm: 0.1 },
        verifiedThreshold: 0.75,
        pendingThreshold: 0.45,
        ruleVersion: 'attn-test',
      };
      // qr=1,geo=0,time=0,confirm=0 → 0.70 (기본이면 0.35)
      const r = computeVerification(
        { qrNfc: 1, geofence: 0, timeWindow: 0, employerConfirm: 0 },
        customCfg,
      );
      expect(r.score).toBeCloseTo(0.7, 3);
      expect(r.status).toBe('pending_auto_retry');
    });

    it('주입한 임계값으로 분기 경계가 이동한다', () => {
      const lowThresholds: VerificationConfig = {
        ...DEFAULT_VERIFICATION_CONFIG,
        verifiedThreshold: 0.3,
        pendingThreshold: 0.1,
      };
      // 0.325(T4 입력)가 verified 로 승격
      const r = computeVerification(
        { qrNfc: 0, geofence: 0.5, timeWindow: 1, employerConfirm: 0 },
        lowThresholds,
      );
      expect(r.score).toBeCloseTo(0.325, 3);
      expect(r.status).toBe('verified');
    });
  });
});
