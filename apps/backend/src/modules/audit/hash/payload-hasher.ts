import { createHash } from 'crypto';

/**
 * payload_hash 산출 파이프라인 (03_IMPL §M9.4 / §M9.7.1) — 순수 함수.
 *
 *   정규화(키 정렬 · PII 마스킹) → 직렬화 → SHA-256(hex)
 *
 * 원본 payload 는 저장하지 않는다(개인정보 최소화 + 변조 검출). 동일 의미의 payload 는
 * 키 순서에 무관하게 동일 해시를 내고, 1바이트라도 다르면 해시가 달라진다(T-8).
 */

const PII_KEYS = new Set([
  'phone',
  'phonenumber',
  'accountno',
  'accountnumber',
  'account',
  'holdername',
  'name',
  'fullname',
  'birthyear',
  'birth',
  'rrn', // 주민등록번호
  'email',
  'code',
  'codehash',
  'bankcode',
  'address',
  'lat',
  'lng',
  'latitude',
  'longitude',
]);

/** 짧은 값은 완전 마스킹, 그 외는 끝 2자리만 노출(길이 단서 최소화). */
function maskValue(v: unknown): string {
  if (v == null) return '***';
  const s = String(v);
  if (s.length <= 4) return '***';
  return `***${s.slice(-2)}`;
}

/**
 * PII 마스킹 (03_IMPL §M9.7.1 maskPII). 알려진 PII 키는 값을 마스킹하고,
 * 중첩 객체/배열은 재귀 처리한다. 비-PII 메타는 보존한다.
 */
export function maskPII(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((v) => maskPII(v));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (PII_KEYS.has(k.toLowerCase())) {
        out[k] = maskValue(v);
      } else {
        out[k] = maskPII(v);
      }
    }
    return out;
  }
  return value;
}

/**
 * 키 순서에 무관한 결정적 직렬화(재귀적으로 객체 키를 정렬).
 * JSON.stringify 의 replacer 키 배열은 "전 레벨 공통" 적용이라 중첩 키 순서 결정성을 보장하지
 * 못하므로 직접 정렬한다(T-8 결정성).
 */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((v) => sortDeep(v));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      out[k] = sortDeep((value as Record<string, unknown>)[k]);
    }
    return out;
  }
  return value;
}

/**
 * payload 의 SHA-256 해시: 정규화(마스킹 → 키정렬 직렬화) 후 해시(hex 64자).
 * 마스킹을 해시 입력에 포함해, 평문 PII 가 해시 입력에도 노출되지 않게 한다(T-10).
 */
export function hashPayload(payload: Record<string, unknown>): string {
  const masked = maskPII(payload);
  const normalized = stableStringify(masked);
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/** PayloadHasher 포트 구현(주입 가능). */
export class PayloadHasher {
  hash(payload: Record<string, unknown>): string {
    return hashPayload(payload);
  }

  mask(payload: Record<string, unknown>): unknown {
    return maskPII(payload);
  }
}
