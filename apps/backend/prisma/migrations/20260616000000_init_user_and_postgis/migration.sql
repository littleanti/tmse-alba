-- 틈새알바 v3 — 초기 마이그레이션 (03_IMPL §M0.2 / §M0.5)
-- PostGIS 확장 활성화 + User 테이블 생성.
-- (이 환경은 DB 가 없어 실행하지 않으나, 명세대로 파일을 둔다.)

-- PostGIS 확장 (좌표 컬럼/GiST 인덱스는 M2/M5 에서 추가)
CREATE EXTENSION IF NOT EXISTS postgis;

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('senior', 'employer', 'agency_admin', 'system');

-- CreateEnum
CREATE TYPE "AuthStatus" AS ENUM ('pending', 'verified', 'suspended');

-- CreateTable
CREATE TABLE "users" (
    "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
    "role"        "UserRole" NOT NULL,
    "name"        VARCHAR(100) NOT NULL,
    "phone"       VARCHAR(20) NOT NULL,
    "birth_year"  INTEGER,
    "auth_status" "AuthStatus" NOT NULL DEFAULT 'pending',
    "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users" ("phone");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users" ("role");

-- CreateIndex
CREATE INDEX "users_auth_status_idx" ON "users" ("auth_status");
