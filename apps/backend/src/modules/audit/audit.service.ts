import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { hashPayload, maskPII } from './hash/payload-hasher';
import { AUDIT_EVENT_CATALOG, AuditEventType } from './audit-event-type.enum';

/** 행위 주체 분류 (03_IMPL §M9.3.1). */
export type AuditActorType = 'user' | 'system' | 'external_api';

/**
 * 구조화 감사 기록 단일 진입점 (03_IMPL §M9.6).
 * 인터셉터(동기)·이벤트 구독(비동기) 양 경로가 동일하게 이 입력으로 record 한다.
 */
export interface AuditRecordInput {
  actorType: AuditActorType;
  actorId?: string | null;
  eventType: AuditEventType | string;
  entityType: string;
  entityId: string;
  payload?: Record<string, unknown>;
  correlationId?: string | null;
  ruleVersion?: string | null;
}

/**
 * AuditService (03_IMPL §M1.11 → §M9 전 구간 확장).
 *
 * 두 진입점을 제공한다:
 *  - record(...positional): M1~M8 가 이미 쓰는 레거시 시그니처(호환 유지, 점-표기 eventType).
 *  - recordEvent(input):    M9 구조화 진입점(§M9.5 카탈로그 actorType/ruleVersion 포함).
 *
 * 어느 경로든 payload 는 PII 마스킹 후 저장하고, 원본 payload 의 SHA-256 해시를 payloadHash 로 보관한다.
 * DB 가 없는 환경에서도 부트/요청이 깨지지 않도록 기록 실패는 흡수한다(경고 로그).
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * 레거시 감사 기록(M1~M8 호환). actorId 가 있으면 actorType='user', 없으면 'system' 으로 추론한다.
   * @param eventType 예: 'auth.verify.success' / 'payout.requested'
   * @param entity entity_type 예: 'user' / 'Payout'
   * @param entityId 대상 식별자
   * @param payload 메타데이터(PII 마스킹 후 저장)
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
    await this.persist({
      actorType: actor ? 'user' : 'system',
      actorId: actor,
      eventType,
      entityType: entity,
      entityId: entityId ?? '',
      payload,
      correlationId,
      ruleVersion: null,
    });
  }

  /**
   * 구조화 감사 기록(M9). §M9.5 카탈로그 사건은 누락 검증을 위해 필수 payload 필드를 점검한다
   * (누락 시 차단하지 않고 경고만 — 감사 기록 자체가 사라지는 것을 막는다).
   */
  async recordEvent(input: AuditRecordInput): Promise<void> {
    this.assertCatalogContract(input);
    await this.persist(input);
  }

  /** 공통 영속화: 마스킹 → 해시 → INSERT. 실패는 흡수. */
  private async persist(input: AuditRecordInput): Promise<void> {
    const payload = input.payload ?? {};
    const masked = maskPII(payload);
    const payloadHash = hashPayload(payload);
    try {
      await this.prisma.auditEvent.create({
        data: {
          actorType: input.actorType,
          actor: input.actorId ?? undefined,
          eventType: String(input.eventType),
          entity: input.entityType,
          entityId: input.entityId || undefined,
          payload: masked as object,
          payloadHash,
          correlationId: input.correlationId ?? undefined,
          ruleVersion: input.ruleVersion ?? undefined,
        },
      });
    } catch (err) {
      this.logger.warn(
        `audit record 실패(흡수): ${String(input.eventType)} — ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  /** §M9.5 카탈로그 계약 점검(필수 필드 누락 경고). 카탈로그 외 eventType 은 통과. */
  private assertCatalogContract(input: AuditRecordInput): void {
    const spec = AUDIT_EVENT_CATALOG[input.eventType as AuditEventType];
    if (!spec) return;
    const payload = input.payload ?? {};
    const missing = spec.requiredPayloadFields.filter((f) => !(f in payload));
    if (missing.length > 0) {
      this.logger.warn(
        `audit ${String(input.eventType)} 필수 payload 필드 누락: ${missing.join(', ')}`,
      );
    }
  }
}

// 레거시 import 경로 호환: 기존 코드가 './audit.service' 에서 가져오던 헬퍼를 재노출한다.
export { hashPayload, maskPII } from './hash/payload-hasher';
