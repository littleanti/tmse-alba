-- 틈새알바 v3 — M5 마이그레이션 (03_IMPL §M5.3)
-- 소유 테이블: mobility_plan, boarding_event, attendance_event, work_completion_proof.
-- application/job/users 는 이름으로만 참조하며 여기서 재정의하지 않는다.
-- PostGIS 확장(CREATE EXTENSION postgis)은 M0/M2 에서 활성화 완료 전제.
-- (이 환경은 DB 가 없어 실행하지 않으나, 명세대로 좌표는 geography(Point,4326)+GiST 로 둔다.)
--
-- 좌표 저장 원칙(03_IMPL §M5.3.2): lat/lng 는 API 입출력에서만 분리 숫자로 다루고,
-- 실 DB 저장은 단일 geography(Point) 컬럼 + GiST 인덱스로 ST_DWithin/ST_Distance 를 최적화한다.
-- Prisma 스키마(DB 없는 환경)는 동등성을 위해 lat/lng 숫자 컬럼으로 두되,
-- 본 SQL 은 명세대로 geography 컬럼 + GiST 를 단일 진실원천으로 적용한다.

-- ─────────────────────────── Enum (03_IMPL §M5.3.1) ───────────────────────────
CREATE TYPE "MobilityStatus"   AS ENUM ('planned', 'boarding', 'arrived', 'failed');
CREATE TYPE "BoardingMethod"   AS ENUM ('qr', 'nfc', 'gps', 'ble');
CREATE TYPE "AttendanceType"   AS ENUM ('check_in', 'check_out');
CREATE TYPE "AttendanceMethod" AS ENUM ('qr', 'nfc', 'gps', 'employer_confirm');
CREATE TYPE "ProofStatus"      AS ENUM ('pending', 'pending_auto_retry', 'verified', 'rejected_or_no_show');

-- ─────────────────────────── MobilityPlan (03_IMPL §M5.3.2) ───────────────────────────
CREATE TABLE "mobility_plan" (
    "id"             UUID NOT NULL DEFAULT gen_random_uuid(),
    "application_id" UUID NOT NULL,
    "pickup_point"   geography(Point, 4326) NOT NULL,   -- API 입출력은 lat/lng 로 투영
    "pickup_time"    TIMESTAMPTZ NOT NULL,
    "vehicle_ref"    VARCHAR(64),                        -- 차량 식별(외부)
    "route_seq"      INTEGER,                            -- 픽업 순번(다인 탑승)
    "status"         "MobilityStatus" NOT NULL DEFAULT 'planned',
    "arrived_at"     TIMESTAMPTZ,
    "created_at"     TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updated_at"     TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "mobility_plan_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "uq_mobility_plan_application" UNIQUE ("application_id")
);

ALTER TABLE "mobility_plan" ADD CONSTRAINT "mobility_plan_application_id_fkey"
    FOREIGN KEY ("application_id") REFERENCES "application" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "gix_mobility_plan_pickup" ON "mobility_plan" USING GIST ("pickup_point");
CREATE INDEX "ix_mobility_plan_status"  ON "mobility_plan" ("status", "pickup_time");

-- ─────────────────────────── BoardingEvent (03_IMPL §M5.3.3) ───────────────────────────
CREATE TABLE "boarding_event" (
    "id"               UUID NOT NULL DEFAULT gen_random_uuid(),
    "mobility_plan_id" UUID NOT NULL,
    "senior_id"        UUID NOT NULL,
    "method"           "BoardingMethod" NOT NULL,
    "confidence"       NUMERIC(4,3) NOT NULL,
    "event_time"       TIMESTAMPTZ NOT NULL DEFAULT now(),
    "geo"              geography(Point, 4326),           -- gps/ble 시 단말 좌표
    "token_jti"        VARCHAR(64),                      -- 사용된 탑승 토큰 jti(중복 방지)
    "created_at"       TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "boarding_event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_boarding_confidence" CHECK ("confidence" >= 0 AND "confidence" <= 1)
);

ALTER TABLE "boarding_event" ADD CONSTRAINT "boarding_event_mobility_plan_id_fkey"
    FOREIGN KEY ("mobility_plan_id") REFERENCES "mobility_plan" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "boarding_event" ADD CONSTRAINT "boarding_event_senior_id_fkey"
    FOREIGN KEY ("senior_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "ix_boarding_plan" ON "boarding_event" ("mobility_plan_id", "event_time");
-- jti 재사용(중복 탑승) 차단: NULL 은 허용, 비-NULL 은 유일
CREATE UNIQUE INDEX "uq_boarding_jti" ON "boarding_event" ("token_jti") WHERE "token_jti" IS NOT NULL;

-- ─────────────────────────── AttendanceEvent (03_IMPL §M5.3.4) ───────────────────────────
CREATE TABLE "attendance_event" (
    "id"             UUID NOT NULL DEFAULT gen_random_uuid(),
    "application_id" UUID NOT NULL,
    "type"           "AttendanceType" NOT NULL,
    "method"         "AttendanceMethod" NOT NULL,
    "confidence"     NUMERIC(4,3) NOT NULL,
    "event_time"     TIMESTAMPTZ NOT NULL DEFAULT now(),
    "geo"            geography(Point, 4326),
    "actor_id"       UUID,                               -- employer_confirm 시 구인자
    "created_at"     TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "attendance_event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_attendance_confidence" CHECK ("confidence" >= 0 AND "confidence" <= 1)
);

ALTER TABLE "attendance_event" ADD CONSTRAINT "attendance_event_application_id_fkey"
    FOREIGN KEY ("application_id") REFERENCES "application" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "attendance_event" ADD CONSTRAINT "attendance_event_actor_id_fkey"
    FOREIGN KEY ("actor_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 같은 application 동일 type 중복 기록 허용(재시도/다중신호) → 점수 계산은 최신/최고 신뢰값 사용
CREATE INDEX "ix_attendance_app" ON "attendance_event" ("application_id", "type", "event_time");

-- ─────────────────────────── WorkCompletionProof (03_IMPL §M5.3.5) ───────────────────────────
CREATE TABLE "work_completion_proof" (
    "id"                      UUID NOT NULL DEFAULT gen_random_uuid(),
    "application_id"          UUID NOT NULL,
    "check_in_event_id"       UUID,
    "check_out_event_id"      UUID,
    "verification_score"      NUMERIC(4,3) NOT NULL,
    "qr_nfc_signal"           NUMERIC(4,3) NOT NULL DEFAULT 0,
    "geofence_signal"         NUMERIC(4,3) NOT NULL DEFAULT 0,
    "time_window_signal"      NUMERIC(4,3) NOT NULL DEFAULT 0,
    "employer_confirm_signal" NUMERIC(4,3) NOT NULL DEFAULT 0,
    "status"                  "ProofStatus" NOT NULL DEFAULT 'pending',
    "rule_version"            VARCHAR(32) NOT NULL DEFAULT 'attn-v1',  -- 가중치/임계값 버전
    "created_at"              TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updated_at"              TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "work_completion_proof_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "uq_proof_application" UNIQUE ("application_id"),   -- 1 신청 = 1 증빙
    CONSTRAINT "chk_proof_score" CHECK ("verification_score" >= 0 AND "verification_score" <= 1)
);

ALTER TABLE "work_completion_proof" ADD CONSTRAINT "work_completion_proof_application_id_fkey"
    FOREIGN KEY ("application_id") REFERENCES "application" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "work_completion_proof" ADD CONSTRAINT "work_completion_proof_check_in_event_id_fkey"
    FOREIGN KEY ("check_in_event_id") REFERENCES "attendance_event" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "work_completion_proof" ADD CONSTRAINT "work_completion_proof_check_out_event_id_fkey"
    FOREIGN KEY ("check_out_event_id") REFERENCES "attendance_event" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "ix_proof_status" ON "work_completion_proof" ("status", "created_at");
