-- 틈새알바 v3 — M9 마이그레이션 (03_IMPL §M9.3)
-- 소유 테이블: audit_event(M1 가 생성, M9 가 actor_type·rule_version·인덱스를 확정),
--             automation_failure(M9 신규 부속 운영 테이블).
-- 그 외 테이블(payout/risk_signal/welfare_rule/dashboard_metric ...)은 이름으로만 참조하며 재정의하지 않는다.
-- (이 환경은 DB 가 없어 실행하지 않으나, 명세대로 DDL 을 단일 진실원천으로 둔다.)

-- ─────────────────────────── Enums (03_IMPL §M9.3) ───────────────────────────
CREATE TYPE "AuditActorType" AS ENUM ('user', 'system', 'external_api');
CREATE TYPE "AutomationFailureType" AS ENUM ('stt', 'mobility', 'attendance', 'payout', 'welfare');
CREATE TYPE "AutomationFailureStatus" AS ENUM ('open', 'retrying', 'resolved', 'held', 'escalated');

-- ─────────────────────── audit_event 확장 (M1 → M9, §M9.3.1) ───────────────────────
-- M9 가 actor_type / rule_version 컬럼과 §M9.3.1 조회 인덱스를 추가한다.
-- entity(entity_type) 폭을 48 로 확장(payout/risk_signal/welfare_rule 등 긴 타입 수용).
ALTER TABLE "audit_event"
  ADD COLUMN "actor_type"   "AuditActorType" NOT NULL DEFAULT 'system',
  ADD COLUMN "rule_version" VARCHAR(32);
ALTER TABLE "audit_event" ALTER COLUMN "entity" TYPE VARCHAR(48);

-- M1 인덱스 정리 후 §M9.3.1 확정 인덱스로 재구성.
DROP INDEX IF EXISTS "audit_event_event_type_idx";
CREATE INDEX "audit_event_event_type_created_at_idx" ON "audit_event" ("event_type", "created_at" DESC);
CREATE INDEX "audit_event_actor_type_actor_idx"       ON "audit_event" ("actor_type", "actor");
CREATE INDEX "audit_event_correlation_id_idx"          ON "audit_event" ("correlation_id");
CREATE INDEX "audit_event_created_at_idx"              ON "audit_event" ("created_at" DESC);

-- 변조 방지(§M9.3.1): 감사 테이블은 INSERT 만 허용. 런타임 롤에서 UPDATE/DELETE 권한 회수.
-- (역할명은 환경별로 다를 수 있으므로 배포 파이프라인에서 실 롤명으로 치환한다.)
-- REVOKE UPDATE, DELETE ON "audit_event" FROM app_runtime_role;

-- ─────────────────────── automation_failure (§M9.3.2) ───────────────────────
CREATE TABLE "automation_failure" (
    "id"              UUID NOT NULL DEFAULT gen_random_uuid(),
    "failure_type"    "AutomationFailureType" NOT NULL,
    "entity_type"     VARCHAR(48) NOT NULL,
    "entity_id"       VARCHAR(64) NOT NULL,
    "cause_key"       VARCHAR(64) NOT NULL,                 -- 집계 단위: 'payout.pg_timeout' 등 정규화 원인 키
    "detail_hash"     VARCHAR(64),                          -- 상세(마스킹 후) 해시
    "idempotency_key" VARCHAR(96),                          -- 재시도 멱등 가드
    "status"          "AutomationFailureStatus" NOT NULL DEFAULT 'open',
    "retry_count"     INT NOT NULL DEFAULT 0,
    "max_retry"       INT NOT NULL DEFAULT 5,
    "next_retry_at"   TIMESTAMPTZ,
    "policy_review"   BOOLEAN NOT NULL DEFAULT FALSE,        -- 반복 원인 → 정책값 조정 후보
    "created_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updated_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "automation_failure_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "automation_failure_failure_type_status_idx" ON "automation_failure" ("failure_type", "status");
CREATE INDEX "automation_failure_cause_key_created_at_idx" ON "automation_failure" ("cause_key", "created_at" DESC);
CREATE INDEX "automation_failure_policy_review_idx"        ON "automation_failure" ("policy_review") WHERE "policy_review" = TRUE;
CREATE UNIQUE INDEX "automation_failure_idempotency_key_key" ON "automation_failure" ("idempotency_key") WHERE "idempotency_key" IS NOT NULL;
