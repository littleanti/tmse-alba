import { SetMetadata } from '@nestjs/common';
import type { AuditEventType } from './audit-event-type.enum';

export const AUDIT_META = 'audit_meta';

/**
 * @Audit 메타 (03_IMPL §M9.7.2). 동기 요청 경로에서 응답 성공 시 자동으로 감사 기록한다.
 * resolveId: 응답 본문에서 entity_id 추출. ruleVersion: 응답에서 룰버전 스냅샷 추출(선택).
 */
export interface AuditMeta {
  eventType: AuditEventType;
  entityType: string;
  resolveId: (res: unknown) => string;
  ruleVersion?: (res: unknown) => string | undefined;
}

/** 핸들러에 부착하면 AuditInterceptor 가 성공 응답을 §M9.5 카탈로그로 자동 기록한다. */
export const Audit = (meta: AuditMeta) => SetMetadata(AUDIT_META, meta);
