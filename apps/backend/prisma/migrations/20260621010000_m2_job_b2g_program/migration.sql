-- 틈새알바 v3 — M2 마이그레이션 (03_IMPL §M2.2)
-- B2GProgram → Job 순서로 추가. 좌표는 PostGIS geography(Point,4326)
-- site_geog/pickup_geog + GiST 인덱스가 단일 진실원천이며, site_lat/lng·pickup_lat/lng 는
-- 클라이언트 입출력 편의용 보조 컬럼이다.
-- (이 환경은 DB 가 없어 실행하지 않으나, 명세대로 파일을 둔다.
--  PostGIS 미설치 환경에서 Prisma 로 적용하려면 geography 블록은 주석 처리되어 있어도 무방하다.)

-- PostGIS 확장 보장 (M0 에서 활성화되었다고 가정하되, 없으면 본 마일스톤에서 보장)
CREATE EXTENSION IF NOT EXISTS postgis;

-- CreateEnum
CREATE TYPE "JobWorkType"  AS ENUM ('harvest', 'sorting', 'cleaning', 'dishwashing', 'packing', 'etc');
CREATE TYPE "JobIntensity" AS ENUM ('low', 'medium', 'high');
CREATE TYPE "JobPosture"   AS ENUM ('sitting', 'standing', 'mixed', 'bending');
CREATE TYPE "JobLoadWeight" AS ENUM ('none', 'light', 'medium', 'heavy');
CREATE TYPE "JobStatus"    AS ENUM ('open', 'matching', 'filled', 'done', 'cancelled');

-- CreateTable: B2GProgram (M2 소유) — 지자체·센터·농협 사업 단위
CREATE TABLE "b2g_program" (
    "id"                 UUID NOT NULL DEFAULT gen_random_uuid(),
    "agency_id"          UUID NOT NULL,
    "program_name"       VARCHAR(120) NOT NULL,
    "budget_code"        VARCHAR(60)  NOT NULL,
    "period_start"       DATE NOT NULL,
    "period_end"         DATE NOT NULL,
    "support_policy"     JSONB NOT NULL DEFAULT '{}',
    "report_template_id" UUID,
    "created_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "b2g_program_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "b2g_period_valid" CHECK ("period_end" >= "period_start")
);
ALTER TABLE "b2g_program" ADD CONSTRAINT "b2g_program_agency_id_fkey"
    FOREIGN KEY ("agency_id") REFERENCES "agency" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "idx_b2g_program_agency" ON "b2g_program" ("agency_id");

-- CreateTable: Job (M2 소유) — 아이콘 기반 공고
-- 좌표 단일 진실원천은 site_geog/pickup_geog(geography). lat/lng 는 보조 컬럼.
CREATE TABLE "job" (
    "id"                  UUID NOT NULL DEFAULT gen_random_uuid(),
    "employer_id"         UUID NOT NULL,
    "program_id"          UUID,
    "title"               VARCHAR(120) NOT NULL,
    "work_type"           "JobWorkType" NOT NULL,
    "intensity"           "JobIntensity" NOT NULL DEFAULT 'medium',
    "posture"             "JobPosture"   NOT NULL DEFAULT 'mixed',
    "load_weight"         "JobLoadWeight" NOT NULL DEFAULT 'light',
    "accessibility_tags"  JSONB NOT NULL DEFAULT '[]',
    "wage_per_day"        INTEGER NOT NULL,
    "work_date"           DATE NOT NULL,
    "start_time"          VARCHAR(5) NOT NULL,
    "end_time"            VARCHAR(5) NOT NULL,
    "headcount"           SMALLINT NOT NULL,
    -- 작업지 좌표
    "site_geog"           geography(Point, 4326) NOT NULL,
    "site_lat"            DOUBLE PRECISION NOT NULL,
    "site_lng"            DOUBLE PRECISION NOT NULL,
    "site_address"        VARCHAR(200),
    -- 픽업/집결지
    "pickup_required"     BOOLEAN NOT NULL DEFAULT false,
    "pickup_geog"         geography(Point, 4326),
    "pickup_lat"          DOUBLE PRECISION,
    "pickup_lng"          DOUBLE PRECISION,
    "pickup_address"      VARCHAR(200),
    -- 반복 공고(S): 스키마 선반영
    "recurrence_rule"     JSONB,
    "source_job_id"       UUID,
    "status"              "JobStatus" NOT NULL DEFAULT 'open',
    "created_at"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"          TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "job_headcount_positive" CHECK ("headcount" BETWEEN 1 AND 100),
    CONSTRAINT "job_wage_positive"      CHECK ("wage_per_day" > 0),
    CONSTRAINT "job_time_valid"         CHECK ("end_time" > "start_time"),
    CONSTRAINT "job_pickup_consistent"  CHECK (
        ("pickup_required" = false) OR ("pickup_geog" IS NOT NULL)
    )
);
ALTER TABLE "job" ADD CONSTRAINT "job_employer_id_fkey"
    FOREIGN KEY ("employer_id") REFERENCES "employer_profile" ("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "job" ADD CONSTRAINT "job_program_id_fkey"
    FOREIGN KEY ("program_id") REFERENCES "b2g_program" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "job" ADD CONSTRAINT "job_source_job_id_fkey"
    FOREIGN KEY ("source_job_id") REFERENCES "job" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 인덱스: 거리/지오펜스 쿼리(M4·M5)와 구인자/상태 조회용
CREATE INDEX "idx_job_site_geog"   ON "job" USING GIST ("site_geog");
CREATE INDEX "idx_job_pickup_geog" ON "job" USING GIST ("pickup_geog");
CREATE INDEX "idx_job_employer"    ON "job" ("employer_id");
CREATE INDEX "idx_job_status_date" ON "job" ("status", "work_date");
CREATE INDEX "idx_job_program"     ON "job" ("program_id") WHERE "program_id" IS NOT NULL;

-- 보조 lat/lng → geography 동기화는 service 레이어가 책임진다(입력 시):
--   site_geog   = ST_SetSRID(ST_MakePoint(site_lng, site_lat), 4326)::geography      (경도 먼저)
--   pickup_geog = ST_SetSRID(ST_MakePoint(pickup_lng, pickup_lat), 4326)::geography
-- 본 환경(DB 없음)의 Prisma 스키마는 site_geog/pickup_geog 컬럼을 매핑하지 않고
-- lat/lng 보조 컬럼만 사용한다(M1 SeniorProfile home_loc 처리와 동일 규약).
