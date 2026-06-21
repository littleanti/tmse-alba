-- 틈새알바 v3 — M4 마이그레이션 (03_IMPL §M4.3)
-- 소유 테이블: match_recommendation, application 둘뿐.
-- job/users/voice_intent 는 이름으로만 참조하며 여기서 재정의하지 않는다.
-- PostGIS GiST 인덱스(job.site_geog)는 M2 마이그레이션을 재사용한다(여기서 재정의 금지).
-- (이 환경은 DB 가 없어 실행하지 않으나, 명세대로 파일을 둔다.)

-- Enum: match_reco_status / application_status (Prisma 네이티브 enum 매핑과 일치)
CREATE TYPE "MatchRecoStatus" AS ENUM ('shown', 'accepted', 'expired');
CREATE TYPE "ApplicationStatus" AS ENUM ('applied', 'confirmed', 'cancelled', 'no_show', 'completed');

-- CreateTable: MatchRecommendation (M4 소유) — 후보 산출·노출·수락 이력 + KPI 계측 근거
CREATE TABLE "match_recommendation" (
    "id"                 UUID NOT NULL DEFAULT gen_random_uuid(),
    "job_id"             UUID NOT NULL,
    "senior_id"          UUID NOT NULL,
    "voice_intent_id"    UUID,                                     -- 음성 접수 추적(없으면 NULL=명시조건)
    "score"              NUMERIC(5,4) NOT NULL,                    -- 0.0000~1.0000 가중합
    "distance_score"     NUMERIC(5,4) NOT NULL,
    "work_fit_score"     NUMERIC(5,4) NOT NULL,
    "mobility_score"     NUMERIC(5,4) NOT NULL,                    -- = mobility_success_score
    "schedule_score"     NUMERIC(5,4) NOT NULL,
    "trust_score"        NUMERIC(5,4) NOT NULL,
    "welfare_risk_score" NUMERIC(5,4) NOT NULL,                    -- = welfare_safety_score
    "distance_m"         INTEGER NOT NULL,                         -- 산출 시점 직선/도로 거리(m)
    "rank"               SMALLINT NOT NULL,                        -- 1~3
    "status"             "MatchRecoStatus" NOT NULL DEFAULT 'shown',
    "shown_at"           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, -- KPI: 후보 제시 시각
    "expires_at"         TIMESTAMP(3) NOT NULL,                    -- 노출 만료(기본 +30분)
    "created_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_recommendation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_match_reco_rank" CHECK ("rank" BETWEEN 1 AND 3),
    CONSTRAINT "chk_match_reco_score" CHECK ("score" >= 0 AND "score" <= 1)
);

ALTER TABLE "match_recommendation" ADD CONSTRAINT "match_recommendation_job_id_fkey"
    FOREIGN KEY ("job_id") REFERENCES "job" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "match_recommendation" ADD CONSTRAINT "match_recommendation_senior_id_fkey"
    FOREIGN KEY ("senior_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "match_recommendation" ADD CONSTRAINT "match_recommendation_voice_intent_id_fkey"
    FOREIGN KEY ("voice_intent_id") REFERENCES "voice_intent" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "idx_match_reco_senior_shown" ON "match_recommendation" ("senior_id", "shown_at" DESC);
CREATE INDEX "idx_match_reco_job_status"   ON "match_recommendation" ("job_id", "status");
-- 동일 (공고,시니어) 활성 추천 1건만 허용
CREATE UNIQUE INDEX "uq_match_reco_active" ON "match_recommendation" ("job_id", "senior_id")
    WHERE "status" IN ('shown', 'accepted');

-- CreateTable: Application (M4 소유) — 신청·확정·근무 결과 상태
CREATE TABLE "application" (
    "id"                UUID NOT NULL DEFAULT gen_random_uuid(),
    "job_id"            UUID NOT NULL,
    "senior_id"         UUID NOT NULL,
    "recommendation_id" UUID,                                       -- 추천→신청 전환 추적
    "status"            "ApplicationStatus" NOT NULL DEFAULT 'applied',
    "cancel_reason"     VARCHAR(40),                                -- senior_cancel|expired|capacity_full|rule_block
    "applied_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmed_at"      TIMESTAMP(3),
    "closed_at"         TIMESTAMP(3),                               -- cancelled/no_show/completed 진입 시각
    "created_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"        TIMESTAMP(3) NOT NULL,

    CONSTRAINT "application_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "application" ADD CONSTRAINT "application_job_id_fkey"
    FOREIGN KEY ("job_id") REFERENCES "job" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "application" ADD CONSTRAINT "application_senior_id_fkey"
    FOREIGN KEY ("senior_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "application" ADD CONSTRAINT "application_recommendation_id_fkey"
    FOREIGN KEY ("recommendation_id") REFERENCES "match_recommendation" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 동일 공고 동일 시니어 활성 신청 1건만 허용(중복 신청 차단)
CREATE UNIQUE INDEX "uq_application_active" ON "application" ("job_id", "senior_id")
    WHERE "status" IN ('applied', 'confirmed');
CREATE INDEX "idx_application_job_status" ON "application" ("job_id", "status");
CREATE INDEX "idx_application_senior"     ON "application" ("senior_id", "status");
