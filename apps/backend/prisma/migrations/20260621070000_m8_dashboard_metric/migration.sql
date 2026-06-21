-- 틈새알바 v3 — M8 마이그레이션 (03_IMPL §M8.3)
-- 소유 테이블: dashboard_metric (이 1종만 M8 소유).
-- 그 외 테이블(application/job/payout/risk_signal/b2g_program ...)은 이름으로만 참조하며 재정의하지 않는다.
-- (이 환경은 DB 가 없어 실행하지 않으나, 명세대로 DDL 을 단일 진실원천으로 둔다.)
--
-- 지표 산출식(분자/분모)은 코드 순수 함수(metrics.calc.ts/budget.calc.ts)가 단일 출처이며,
-- 집계 파이프라인이 (agency_id, program_id, metric_key, period) 단위로 멱등 upsert 한다.

-- ─────────────────────────── Enum (03_IMPL §M8.3) ───────────────────────────
CREATE TYPE "DashboardPeriodType" AS ENUM ('realtime', 'daily', 'monthly', 'quarterly');

-- ─────────────────────────── DashboardMetric (03_IMPL §M8.3) ───────────────────────────
-- 기관·사업·기간 단위 지표 스냅샷. 집계 파이프라인이 upsert.
CREATE TABLE "dashboard_metric" (
    "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
    "agency_id"    UUID NOT NULL,                       -- agency 참조
    "program_id"   UUID,                                -- NULL = 기관 전체 합산
    "metric_key"   VARCHAR(64) NOT NULL,                -- 예: 'auto_apply_completion_rate' (§M8.5.2)
    "metric_value" NUMERIC(18,4) NOT NULL,              -- 비율 0~1 / 카운트 정수 / 금액 원 단위
    "numerator"    NUMERIC(18,4),                       -- 정합성·드릴다운용 분자
    "denominator"  NUMERIC(18,4),                       -- 정합성·드릴다운용 분모
    "period_type"  "DashboardPeriodType" NOT NULL,
    "period_start" TIMESTAMPTZ NOT NULL,
    "period_end"   TIMESTAMPTZ NOT NULL,
    "rule_version" VARCHAR(32),                         -- 금액 지표 산출 시 적용된 WelfareRule.version 스냅샷
    "generated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "dashboard_metric_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_metric_period" CHECK ("period_end" >= "period_start")
);

ALTER TABLE "dashboard_metric" ADD CONSTRAINT "dashboard_metric_agency_id_fkey"
    FOREIGN KEY ("agency_id") REFERENCES "agency" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "dashboard_metric" ADD CONSTRAINT "dashboard_metric_program_id_fkey"
    FOREIGN KEY ("program_id") REFERENCES "b2g_program" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 멱등 upsert 보장: program_id 가 NOT NULL 인 사업별 행의 유니크 제약.
-- (PostgreSQL UNIQUE 는 NULL 을 중복 허용하므로 기관 전체 롤업은 아래 partial unique index 로 보강한다.)
CREATE UNIQUE INDEX "uq_dashboard_metric"
    ON "dashboard_metric" ("agency_id", "program_id", "metric_key", "period_type", "period_start", "period_end")
    WHERE "program_id" IS NOT NULL;

-- 기관 전체(program_id NULL) 롤업의 멱등 upsert 보장용 partial unique index.
CREATE UNIQUE INDEX "uq_dashboard_metric_agency_rollup"
    ON "dashboard_metric" ("agency_id", "metric_key", "period_type", "period_start", "period_end")
    WHERE "program_id" IS NULL;

-- 조회 패턴: 기관/사업/기간으로 최신 지표 묶음을 끌어온다.
CREATE INDEX "idx_dashboard_metric_lookup"
    ON "dashboard_metric" ("agency_id", "program_id", "period_type", "period_start" DESC);
CREATE INDEX "idx_dashboard_metric_key"
    ON "dashboard_metric" ("metric_key", "period_start" DESC);
