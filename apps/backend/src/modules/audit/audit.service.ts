import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';

/**
 * AuditService (03_IMPL §M1.11).
 * 가입(verify 성공)·프로필 변경·지급계좌 등록 등을 감사 이벤트로 남긴다.
 * payload 는 PII 마스킹 후 저장하며, 원본 payload 의 SHA-256 해시를 payloadHash 로 보관한다.
 * DB 가 없는 환경에서도 부트/요청이 깨지지 않도록 기록 실패는 흡수한다(경고 로그).
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * 감사 이벤트 기록.
   * @param eventType 예: 'auth.verify.success'
   * @param entity 예: 'user'
   * @param entityId 대상 식별자
   * @param payload 메타데이터(이미 PII 마스킹된 값 권장; maskPII 로 한 번 더 정제)
   * @param actor 행위 주체 user id(없으면 system)
   * @param correlationId 트레이스 상관 id
   */
  async record(
    eventType: string,
    entity: string,
    entityId: string | null,
    payload: Record<string, unknown> = {},
    actor: string | null = null,
    correlationId: string | null = null,
  ): Promise<void> {
    const masked = maskPII(payload);
    const payloadHash = hashPayload(payload);
    try {
      await this.prisma.auditEvent.create({
        data: {
          eventType,
          entity,
          entityId: entityId ?? undefined,
          payload: masked as object,
          payloadHash,
          actor: actor ?? undefined,
          correlationId: correlationId ?? undefined,
        },
      });
    } catch (err) {
      this.logger.warn(
        `audit record 실패(흡수): ${eventType} — ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }
}

/** payload 의 SHA-256 해시(키 정렬 후 직렬화). */
export function hashPayload(payload: Record<string, unknown>): string {
  const stable = JSON.stringify(payload, Object.keys(payload).sort());
  return createHash('sha256').update(stable).digest('hex');
}

const PII_KEYS = new Set([
  'phone',
  'accountno',
  'accountnumber',
  'holdername',
  'name',
  'birthyear',
  'email',
  'code',
  'codehash',
  'bankcode',
]);

/**
 * PII 마스킹 (03_IMPL §M1.6.5 maskPII).
 * - 알려진 PII 키는 값을 마스킹(길이만 노출하는 '***' 형태)한다.
 * - 중첩 객체/배열도 재귀적으로 처리한다.
 * - 명시적으로 안전한 메타(예: maskedTail, isNewUser, authStatus)는 보존한다.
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

function maskValue(v: unknown): string {
  if (v == null) return '***';
  const s = String(v);
  if (s.length <= 4) return '***';
  return `***${s.slice(-2)}`;
}
