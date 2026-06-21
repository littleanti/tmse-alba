-- 틈새알바 v3 — M6 마이그레이션 (03_IMPL §M6.2)
-- 소유 테이블: welfare_rule, wage_record, payout.
-- application/job/users/audit_event 는 이름으로만 참조하며 여기서 재정의하지 않는다.
-- (이 환경은 DB 가 없어 실행하지 않으나, 명세대로 DDL 을 단일 진실원천으로 둔다.)
--
-- 하드코딩 금지 원칙(03_IMPL §M6.1/§M6.5): 세율·금액·지원비율·복지 위험 임계값은
-- 코드/컬럼 기본값이 아니라 welfare_rule.formula_json / threshold_value 에서만 온다.
-- Payout.idempotency_key 의 UNIQUE 제약이 멱등 지급(중복 차단)의 단일 보증이다.

-- ─────────────────────────── Enum (03_IMPL §M6.6 / TRD §8.5) ───────────────────────────
CREATE TYPE "PayoutStatus" AS ENUM ('pending', 'requested', 'paid', 'failed', 'retrying', 'held');

-- ─────────────────────────── WelfareRule (03_IMPL §M6.2.1) ───────────────────────────
-- 연도별 복지·세무 룰. (year, rule_key, rule_version) 유니크. 로더는 최신 rule_version 을 resolve.
CREATE TABLE "welfare_rule" (
    "id"              UUID NOT NULL DEFAULT gen_random_uuid(),
    "year"            SMALLINT NOT NULL,                 -- 적용 연도(예: 2026)
    "rule_key"        VARCHAR(64) NOT NULL,              -- daily_wage_withholding|support_ratio|employer_share|welfare_income_limit
    "threshold_value" NUMERIC(18,4),                     -- 단일 임계값(룰에 따라 NULL 가능)
    "formula_json"    JSONB NOT NULL,                    -- 계산식/구간/공제 파라미터
    "source_note"     TEXT,                              -- 근거(고시/법령/내부정책)
    "rule_version"    INTEGER NOT NULL,                  -- 동일 (year, rule_key) 내 버전
    "effective_from"  DATE NOT NULL,
    "created_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "welfare_rule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "uq_welfare_rule" UNIQUE ("year", "rule_key", "rule_version")
);

-- 룰 로더 lookup: (연도, 룰키) 로 최신 버전 DESC 를 빠르게 찾는다.
CREATE INDEX "ix_welfare_rule_lookup" ON "welfare_rule" ("year", "rule_key", "rule_version" DESC);

-- ─────────────────────────── WageRecord (03_IMPL §M6.2.2) ───────────────────────────
-- 근무 1건의 임금 사실. (job_id, senior_id) 유니크로 동일 근무 중복 기록 차단(upsert 멱등).
CREATE TABLE "wage_record" (
    "id"             UUID NOT NULL DEFAULT gen_random_uuid(),
    "senior_id"      UUID NOT NULL,                      -- users 참조
    "job_id"         UUID NOT NULL,                      -- job(M2) 참조
    "gross_amount"   NUMERIC(18,2) NOT NULL,             -- 세전 일당
    "taxable_amount" NUMERIC(18,2) NOT NULL,             -- 과세표준(일 공제 반영)
    "income_type"    VARCHAR(20) NOT NULL DEFAULT 'daily_wage',
    "work_date"      DATE NOT NULL,
    "year"           SMALLINT NOT NULL,                  -- 룰 매칭용(work_date 연도)
    "rule_version"   INTEGER NOT NULL,                   -- 계산에 사용된 daily_wage_withholding 버전
    "created_at"     TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "wage_record_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "wage_record" ADD CONSTRAINT "wage_record_senior_id_fkey"
    FOREIGN KEY ("senior_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "ix_wage_record_senior_year" ON "wage_record" ("senior_id", "year");
CREATE UNIQUE INDEX "uq_wage_record_job_senior" ON "wage_record" ("job_id", "senior_id");

-- ─────────────────────────── Payout (03_IMPL §M6.2.3) ───────────────────────────
-- 지급 원장 + 상태 머신 + 멱등키. idempotency_key = application_id:completion_proof_id 에 UNIQUE.
CREATE TABLE "payout" (
    "id"              UUID NOT NULL DEFAULT gen_random_uuid(),
    "application_id"  UUID NOT NULL,                      -- application(M4) 참조
    "senior_id"       UUID NOT NULL,                      -- users 참조
    "employer_id"     UUID NOT NULL,                      -- users 참조
    "wage_record_id"  UUID,                               -- wage_record 참조
    "gross"           NUMERIC(18,2) NOT NULL,
    "tax"             NUMERIC(18,2) NOT NULL,
    "support_amount"  NUMERIC(18,2) NOT NULL DEFAULT 0,   -- 기관 지원금
    "employer_amount" NUMERIC(18,2) NOT NULL,             -- 구인자 부담액
    "net"             NUMERIC(18,2) NOT NULL,             -- 시니어 실지급액
    "status"          "PayoutStatus" NOT NULL DEFAULT 'pending',
    "idempotency_key" VARCHAR(128) NOT NULL,              -- application_id:completion_proof_id
    "retry_count"     INTEGER NOT NULL DEFAULT 0,
    "fail_reason"     TEXT,
    "gateway_ref"     VARCHAR(128),                       -- PG/은행 거래 참조
    "rule_versions"   JSONB NOT NULL DEFAULT '{}',        -- 적용 룰 버전 스냅샷
    "requested_at"    TIMESTAMPTZ,
    "paid_at"         TIMESTAMPTZ,
    "work_date"       DATE,                               -- wallet 표시용(wage_record.work_date 사본)
    "created_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updated_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "payout_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "uq_payout_idem" UNIQUE ("idempotency_key"),
    CONSTRAINT "ck_payout_status" CHECK ("status" IN
        ('pending', 'requested', 'paid', 'failed', 'retrying', 'held'))
);

ALTER TABLE "payout" ADD CONSTRAINT "payout_senior_id_fkey"
    FOREIGN KEY ("senior_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payout" ADD CONSTRAINT "payout_employer_id_fkey"
    FOREIGN KEY ("employer_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payout" ADD CONSTRAINT "payout_wage_record_id_fkey"
    FOREIGN KEY ("wage_record_id") REFERENCES "wage_record" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "ix_payout_senior_status" ON "payout" ("senior_id", "status");
CREATE INDEX "ix_payout_status_retry"  ON "payout" ("status", "retry_count");
