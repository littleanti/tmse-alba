import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DEFAULT_VERIFICATION_CONFIG,
  type VerificationConfig,
} from './verification.logic';
import { DEFAULT_GEOFENCE_CONFIG, type GeofenceConfig } from './geofence.logic';
import { DEFAULT_TIME_WINDOW_CONFIG, type TimeWindowConfig } from './time-window.logic';

export const VERIFICATION_CONFIG = Symbol('VERIFICATION_CONFIG');

/**
 * 출근 검증 가중치/임계값을 코드 상수가 아니라 주입 가능한 설정으로 제공한다(03_IMPL §M5 격리 포인트).
 * 환경변수가 있으면 덮어쓰고, 없으면 DEFAULT_VERIFICATION_CONFIG 를 사용한다.
 * 가중치 합이 1.0 에서 벗어나도 거부하지 않는다(PoC 재조정 자유도 보장; 점수는 그대로 가중합).
 */
function num(config: ConfigService, key: string, fallback: number): number {
  const raw = config.get<string>(key);
  if (raw === undefined || raw === null || raw === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function buildVerificationConfig(config: ConfigService): VerificationConfig {
  const d = DEFAULT_VERIFICATION_CONFIG;
  return {
    weights: {
      qrNfc: num(config, 'ATTN_WEIGHT_QR_NFC', d.weights.qrNfc),
      geofence: num(config, 'ATTN_WEIGHT_GEOFENCE', d.weights.geofence),
      timeWindow: num(config, 'ATTN_WEIGHT_TIME_WINDOW', d.weights.timeWindow),
      employerConfirm: num(config, 'ATTN_WEIGHT_EMPLOYER_CONFIRM', d.weights.employerConfirm),
    },
    verifiedThreshold: num(config, 'ATTN_VERIFIED_THRESHOLD', d.verifiedThreshold),
    pendingThreshold: num(config, 'ATTN_PENDING_THRESHOLD', d.pendingThreshold),
    ruleVersion: config.get<string>('ATTN_RULE_VERSION') ?? d.ruleVersion,
  };
}

/**
 * M5 설정 묶음(검증·지오펜스·시간대·기능 플래그). 모든 임계값/반경/버퍼는 주입 가능.
 */
@Injectable()
export class MobilityConfig {
  readonly verification: VerificationConfig;
  readonly geofence: GeofenceConfig;
  readonly timeWindow: TimeWindowConfig;
  /** NFC/BLE 격리 플래그(03_IMPL §M5.6.6). false 면 nfc/ble method 입력에 422. */
  readonly enableNfcBle: boolean;
  /** 탑승 토큰 발급 윈도우(분): [pickup-before, pickup+after]. */
  readonly boardingTokenBeforeMin: number;
  readonly boardingTokenAfterMin: number;
  /** 미탑승 판정 유예(분). pickup_time + grace 초과 시 failed. */
  readonly boardingGraceMin: number;
  /** pending_auto_retry 재평가 지연(ms). */
  readonly reverifyDelayMs: number;

  constructor(config: ConfigService) {
    this.verification = buildVerificationConfig(config);
    this.geofence = {
      radiusM: num(config, 'GEOFENCE_RADIUS_M', DEFAULT_GEOFENCE_CONFIG.radiusM),
      bufferM: num(config, 'GEOFENCE_BUFFER_M', DEFAULT_GEOFENCE_CONFIG.bufferM),
    };
    this.timeWindow = {
      graceMin: num(config, 'TIME_WINDOW_GRACE_MIN', DEFAULT_TIME_WINDOW_CONFIG.graceMin),
    };
    this.enableNfcBle = (config.get<string>('ENABLE_NFC_BLE') ?? 'false') === 'true';
    this.boardingTokenBeforeMin = num(config, 'BOARDING_TOKEN_BEFORE_MIN', 20);
    this.boardingTokenAfterMin = num(config, 'BOARDING_TOKEN_AFTER_MIN', 30);
    this.boardingGraceMin = num(config, 'BOARDING_GRACE_MIN', 10);
    this.reverifyDelayMs = num(config, 'REVERIFY_DELAY_MS', 5 * 60_000);
  }
}
