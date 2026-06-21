/**
 * 전 구간 감사 이벤트 카탈로그 (03_IMPL §M9.5 / TRD §9.3).
 *
 * AuditService 가 일괄 기록하는 "정규" 사건 10+종. 모든 사건은 인터셉터(동기) 또는
 * 도메인 이벤트 구독(비동기)으로 단일 경로(AuditService.recordEvent)를 거친다.
 *
 * 주의: 기존 마일스톤(M1~M8)이 이미 사용하는 점-표기 eventType('payout.requested' 등)은
 * AuditService.record(positional) 로 계속 기록된다. 본 enum 은 §M9.5 표의 정규 사건을 고정해
 * 누락 검증·대시보드 매핑의 단일 출처로 삼는다.
 */
export enum AuditEventType {
  APPLICATION_CREATED = 'APPLICATION_CREATED',
  MATCH_RECOMMENDED = 'MATCH_RECOMMENDED',
  APPLICATION_CONFIRMED = 'APPLICATION_CONFIRMED',
  BOARDING_RECORDED = 'BOARDING_RECORDED',
  ATTENDANCE_RECORDED = 'ATTENDANCE_RECORDED',
  WORK_COMPLETION_VERIFIED = 'WORK_COMPLETION_VERIFIED',
  PAYOUT_REQUESTED = 'PAYOUT_REQUESTED',
  PAYOUT_SUCCEEDED = 'PAYOUT_SUCCEEDED',
  PAYOUT_FAILED = 'PAYOUT_FAILED',
  WELFARE_RISK_ALERTED = 'WELFARE_RISK_ALERTED',
  RULE_CHANGED = 'RULE_CHANGED',
  REPORT_GENERATED = 'REPORT_GENERATED',
  /** 자동화 실패가 분류·영속화될 때 본 마일스톤이 추가 기록하는 사건. */
  AUTOMATION_FAILURE_CAPTURED = 'AUTOMATION_FAILURE_CAPTURED',
}

/** §M9.5 표 — 사건별 actor_type / entity_type / 필수 payload 필드 명세. */
export interface AuditEventSpec {
  actorType: 'user' | 'system' | 'external_api';
  entityType: string;
  /** 마스킹/해시 전 payload 에 반드시 포함되어야 하는 키(누락 검증·계약 테스트 근거). */
  requiredPayloadFields: string[];
  /** 룰 의존 사건이면 true(ruleVersion 스냅샷 권장). */
  ruleDependent?: boolean;
}

/**
 * 카탈로그 명세 (03_IMPL §M9.5 표). actor_type 이 user|system 가변인 사건은
 * 더 권한이 낮은 'user' 를 기본으로 두되, 호출부가 명시 actorType 으로 덮어쓸 수 있다.
 */
export const AUDIT_EVENT_CATALOG: Record<AuditEventType, AuditEventSpec> = {
  [AuditEventType.APPLICATION_CREATED]: {
    actorType: 'user',
    entityType: 'application',
    requiredPayloadFields: ['jobId'],
  },
  [AuditEventType.MATCH_RECOMMENDED]: {
    actorType: 'system',
    entityType: 'match_recommendation',
    requiredPayloadFields: ['candidateCount'],
  },
  [AuditEventType.APPLICATION_CONFIRMED]: {
    actorType: 'system',
    entityType: 'application',
    requiredPayloadFields: ['applicationId'],
  },
  [AuditEventType.BOARDING_RECORDED]: {
    actorType: 'user',
    entityType: 'boarding_event',
    requiredPayloadFields: ['planId'],
  },
  [AuditEventType.ATTENDANCE_RECORDED]: {
    actorType: 'user',
    entityType: 'attendance_event',
    requiredPayloadFields: ['kind'],
  },
  [AuditEventType.WORK_COMPLETION_VERIFIED]: {
    actorType: 'system',
    entityType: 'work_completion_proof',
    requiredPayloadFields: ['score'],
  },
  [AuditEventType.PAYOUT_REQUESTED]: {
    actorType: 'system',
    entityType: 'payout',
    requiredPayloadFields: ['idempotencyKey'],
    ruleDependent: true,
  },
  [AuditEventType.PAYOUT_SUCCEEDED]: {
    actorType: 'external_api',
    entityType: 'payout',
    requiredPayloadFields: ['idempotencyKey'],
  },
  [AuditEventType.PAYOUT_FAILED]: {
    actorType: 'external_api',
    entityType: 'payout',
    requiredPayloadFields: ['idempotencyKey', 'failReason'],
  },
  [AuditEventType.WELFARE_RISK_ALERTED]: {
    actorType: 'system',
    entityType: 'risk_signal',
    requiredPayloadFields: ['level'],
    ruleDependent: true,
  },
  [AuditEventType.RULE_CHANGED]: {
    actorType: 'user',
    entityType: 'welfare_rule',
    requiredPayloadFields: ['ruleKey', 'fromVersion', 'toVersion'],
    ruleDependent: true,
  },
  [AuditEventType.REPORT_GENERATED]: {
    actorType: 'user',
    entityType: 'report',
    requiredPayloadFields: ['reportType'],
  },
  [AuditEventType.AUTOMATION_FAILURE_CAPTURED]: {
    actorType: 'system',
    entityType: 'automation_failure',
    requiredPayloadFields: ['failureType', 'causeKey'],
  },
};
