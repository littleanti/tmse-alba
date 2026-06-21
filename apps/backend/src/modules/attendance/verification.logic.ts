/**
 * 출근 검증 점수 계산 (03_IMPL §M5.6.3, TRD §8.4) — 순수 함수.
 * 가중치/임계값은 코드 상수가 아니라 주입 가능한 VerificationConfig 로 분리한다(격리 포인트):
 * NFC/BLE 현장 정확도 PoC 결과로 재조정 가능하게 둔다.
 * DB/외부 의존성 없이 단위 테스트한다(T1~T5, T8).
 */

/** 신호 입력(0~1 정규화). */
export interface VerificationSignals {
  qrNfc: number; // 0.35 가중
  geofence: number; // 0.25
  timeWindow: number; // 0.20
  employerConfirm: number; // 0.20
}

/** 주입 가능한 가중치/임계값 설정(코드 상수 금지). */
export interface VerificationConfig {
  weights: { qrNfc: number; geofence: number; timeWindow: number; employerConfirm: number };
  verifiedThreshold: number; // 기본 0.75 (이상 → verified)
  pendingThreshold: number; // 기본 0.45 (이상 → pending_auto_retry)
  ruleVersion: string; // 'attn-v1'
}

export type ProofDecision = 'verified' | 'pending_auto_retry' | 'rejected_or_no_show';

export interface VerificationResult {
  score: number;
  status: ProofDecision;
}

const clamp01 = (n: number): number => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));

/**
 * §8.4 가중합 + 임계값 3분기.
 * score = Σ(weight × clamp01(signal)), NUMERIC(4,3) 정밀도로 반올림.
 * 임계값은 포함(>=) 분기: 정확히 0.75 → verified, 정확히 0.45 → pending_auto_retry (T5).
 */
export function computeVerification(
  signals: VerificationSignals,
  cfg: VerificationConfig,
): VerificationResult {
  const s = {
    qrNfc: clamp01(signals.qrNfc),
    geofence: clamp01(signals.geofence),
    timeWindow: clamp01(signals.timeWindow),
    employerConfirm: clamp01(signals.employerConfirm),
  };
  const score =
    cfg.weights.qrNfc * s.qrNfc +
    cfg.weights.geofence * s.geofence +
    cfg.weights.timeWindow * s.timeWindow +
    cfg.weights.employerConfirm * s.employerConfirm;

  const rounded = Math.round(score * 1000) / 1000; // NUMERIC(4,3)
  let status: ProofDecision;
  if (rounded >= cfg.verifiedThreshold) status = 'verified';
  else if (rounded >= cfg.pendingThreshold) status = 'pending_auto_retry';
  else status = 'rejected_or_no_show';
  return { score: rounded, status };
}

/**
 * 기본 설정(03_IMPL §M5.6.3). 가중치 합 = 1.0.
 * 환경변수/주입으로 재조정 가능(PoC 결과 반영). 이 값을 직접 참조하지 말고 DI 로 주입받는다.
 */
export const DEFAULT_VERIFICATION_CONFIG: VerificationConfig = {
  weights: { qrNfc: 0.35, geofence: 0.25, timeWindow: 0.2, employerConfirm: 0.2 },
  verifiedThreshold: 0.75,
  pendingThreshold: 0.45,
  ruleVersion: 'attn-v1',
};
