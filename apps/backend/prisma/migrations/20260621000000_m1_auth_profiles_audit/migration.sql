-- 틈새알바 v3 — M1 마이그레이션 (03_IMPL §M1.3)
-- Agency / SeniorProfile / EmployerProfile / AuditEvent 추가 + User 관계/컬럼 확장.
-- (이 환경은 DB 가 없어 실행하지 않으나, 명세대로 파일을 둔다.)

-- CreateEnum
CREATE TYPE "AgencyType" AS ENUM ('local_gov', 'center', 'nh', 'welfare_org');

-- CreateEnum
CREATE TYPE "PayoutMethod" AS ENUM ('bank_transfer', 'prepaid', 'agency_settle');

-- AlterTable: User.name nullable (OTP 가입 직후 미입력), agency_id FK 추가
ALTER TABLE "users" ALTER COLUMN "name" DROP NOT NULL;
ALTER TABLE "users" ADD COLUMN "agency_id" UUID;

-- CreateTable: Agency
CREATE TABLE "agency" (
    "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
    "name"        VARCHAR(120) NOT NULL,
    "type"        "AgencyType" NOT NULL,
    "region_code" VARCHAR(20) NOT NULL,
    "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agency_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "agency_region_code_idx" ON "agency" ("region_code");

-- FK: users.agency_id -> agency.id
ALTER TABLE "users" ADD CONSTRAINT "users_agency_id_fkey"
    FOREIGN KEY ("agency_id") REFERENCES "agency" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: SeniorProfile (1:1, user_id PK)
-- 명세상 home_loc 은 geography(Point,4326) + GiST 인덱스.
-- 본 환경(DB 없음)에서는 좌표를 home_lat/home_lng 숫자 컬럼으로 보관한다.
-- 실 DB 적용 시 아래 두 컬럼을 geography(Point,4326) 단일 컬럼 + GiST 인덱스로 치환할 수 있다.
CREATE TABLE "senior_profile" (
    "user_id"                UUID NOT NULL,
    "home_lat"               DOUBLE PRECISION,
    "home_lng"               DOUBLE PRECISION,
    "preferred_time_windows" JSONB NOT NULL DEFAULT '[]',
    "avoid_work_types"       TEXT[] NOT NULL DEFAULT '{}',
    "mobility_preference"    VARCHAR(20) NOT NULL DEFAULT 'pickup_ok',
    "accessibility_needs"    JSONB NOT NULL DEFAULT '{}',
    "welfare_flags"          JSONB NOT NULL DEFAULT '{}',
    "payout_account_ref"     VARCHAR(128),
    "tts_enabled"            BOOLEAN NOT NULL DEFAULT true,
    "font_scale"            DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "updated_at"             TIMESTAMP(3) NOT NULL,

    CONSTRAINT "senior_profile_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "senior_profile_font_scale_check" CHECK ("font_scale" BETWEEN 1.0 AND 2.0)
);
ALTER TABLE "senior_profile" ADD CONSTRAINT "senior_profile_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- 실 DB(PostGIS) 적용 시:
--   ALTER TABLE senior_profile ADD COLUMN home_loc geography(Point,4326);
--   CREATE INDEX idx_senior_home_gist ON senior_profile USING GIST (home_loc);

-- CreateTable: EmployerProfile (1:1, user_id PK)
CREATE TABLE "employer_profile" (
    "user_id"           UUID NOT NULL,
    "business_name"     VARCHAR(120) NOT NULL,
    "business_reg_no"   VARCHAR(20),
    "biz_type"          VARCHAR(40),
    "default_site_lat"  DOUBLE PRECISION,
    "default_site_lng"  DOUBLE PRECISION,
    "payout_method"     "PayoutMethod" NOT NULL DEFAULT 'bank_transfer',
    "updated_at"        TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employer_profile_pkey" PRIMARY KEY ("user_id")
);
ALTER TABLE "employer_profile" ADD CONSTRAINT "employer_profile_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE UNIQUE INDEX "uq_employer_reg_no" ON "employer_profile" ("business_reg_no")
    WHERE "business_reg_no" IS NOT NULL;
-- 실 DB(PostGIS) 적용 시:
--   ALTER TABLE employer_profile ADD COLUMN default_site_loc geography(Point,4326);
--   CREATE INDEX idx_employer_site_gist ON employer_profile USING GIST (default_site_loc);

-- CreateTable: AuditEvent (M1: 인증·프로필·계좌 이벤트만 기록, M9 확장)
CREATE TABLE "audit_event" (
    "id"             UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor"          VARCHAR(64),
    "event_type"     VARCHAR(80) NOT NULL,
    "entity"         VARCHAR(40) NOT NULL,
    "entity_id"      VARCHAR(64),
    "payload_hash"   VARCHAR(64),
    "payload"        JSONB NOT NULL DEFAULT '{}',
    "correlation_id" VARCHAR(64),
    "created_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_event_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "audit_event_event_type_idx" ON "audit_event" ("event_type");
CREATE INDEX "audit_event_entity_entity_id_idx" ON "audit_event" ("entity", "entity_id");
