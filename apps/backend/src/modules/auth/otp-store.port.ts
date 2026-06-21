/**
 * OTP 저장소 Port (03_IMPL §M1.3).
 * Redis `otp:{requestId}` 키에 코드 해시·시도수·만료시각을 저장(TTL 180s).
 * 코드 평문 비저장(해시만). 재시도/재발송 카운터를 관리한다.
 *
 * 구현: RedisOtpStore(실/모의 Redis 클라이언트), InMemoryOtpStore(테스트/ DB 없는 환경).
 */
export interface OtpRecord {
  /** 정규화된 E.164 전화번호. */
  phone: string;
  /** OTP 코드 해시(평문 비저장). */
  codeHash: string;
  /** 해시 salt(requestId 기반). */
  salt: string;
  /** 검증 실패 누적 횟수. */
  attempts: number;
  /** 신규 가입 시 부여할 역할(선택). */
  role?: string;
  /** 만료 epoch(ms). */
  expiresAt: number;
}

export interface OtpStore {
  /** requestId 키로 레코드 저장(TTL 초). */
  set(requestId: string, record: OtpRecord, ttlSec: number): Promise<void>;
  /** 레코드 조회(없거나 만료면 null). */
  get(requestId: string): Promise<OtpRecord | null>;
  /** 검증 실패 시 attempts 증가 후 새 값 반환. 레코드 없으면 null. */
  incrAttempts(requestId: string): Promise<number | null>;
  /** 1회용 소비/만료 시 삭제. */
  del(requestId: string): Promise<void>;
}

export const OTP_STORE = Symbol('OTP_STORE');

/** OTP TTL(초). 명세 §M1.3. */
export const OTP_TTL_SEC = 180;

/** 검증 실패 누적 잠금 임계치. 명세 §M1.5 (5회 후 잠금). */
export const OTP_MAX_ATTEMPTS = 5;
