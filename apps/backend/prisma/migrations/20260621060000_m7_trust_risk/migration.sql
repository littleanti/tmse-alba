-- 틈새알바 v3 — M7 마이그레이션 (03_IMPL §M7.2)
-- 소유 테이블: trust_score, risk_signal (이 2종만 M7 소유).
-- users/job/application 은 이름으로만 참조하며 여기서 재정의하지 않는다.
-- (이 환경은 DB 가 없어 실행하지 않으나, 명세대로 DDL 을 단일 진실원천으로 둔다.)
--
-- 점수식/규칙 매핑은 코드 순수 함수(trust-scoring.ts/risk-rules.ts)가 단일 출처이며,
-- rule_version 컬럼으로 산출식/규칙 버전을 추적한다(가중치/규칙 변경 추적).
-- severity='block' + auto_action 이 매칭/신청 하드필터·점수 반영을 구동한다.

-- ─────────────────────────── Enum (03_IMPL §M7.2) ───────────────────────────
CREATE TYPE "RiskSignalType" AS ENUM ('welfare', 'mobility', 'attendance', 'payout', 'safety');
CREATE TYPE "RiskSeverity"   AS ENUM ('info', 'warn', 'block');
CREATE TYPE "RiskAutoAction" AS ENUM (
  'none',               -- 정보성, 조치 없음
  'notify_user',        -- 사용자 알림
  'notify_family',      -- 가족 선택 알림(출발/도착/귀가/이상)
  'rank_down',          -- 매칭 점수 가산점 하향
  'require_confirm',    -- 신청/확정 전 추가 확인 요구
  'block_match',        -- 매칭 하드필터에서 후보 제외
  'block_apply',        -- 신청 자체 차단
  'trigger_alt_search', -- 대체 후보 자동 탐색 트리거(미탑승 등)
  'hold_payout'         -- 지급 보류(M6 연동)
);

-- ─────────────────────────── TrustScore (03_IMPL §M7.2) ───────────────────────────
-- 사용자(주로 시니어)별 신뢰 점수 단일 행(upsert). 5요소 카운터/평균 + 캐시 score.
CREATE TABLE "trust_score" (
    "user_id"                   UUID NOT NULL,                    -- users 참조(PK = 1:1)
    "completed_jobs"            INTEGER NOT NULL DEFAULT 0,       -- 완료 횟수
    "no_show_count"             INTEGER NOT NULL DEFAULT 0,       -- 무단 노쇼 누적
    "cancellation_count"        INTEGER NOT NULL DEFAULT 0,       -- 취소 누적
    "late_cancellation_count"   INTEGER NOT NULL DEFAULT 0,       -- 임박(24h 이내) 취소
    "attendance_confidence_avg" NUMERIC(4,3) NOT NULL DEFAULT 0,  -- 출근 확인률 0~1
    "mobility_success_avg"      NUMERIC(4,3) NOT NULL DEFAULT 0,  -- 통근 성공률 0~1
    "peer_rating_avg"           NUMERIC(3,2),                     -- 상호평가 평균 1~5(NULL=이력 없음)
    "peer_rating_count"         INTEGER NOT NULL DEFAULT 0,
    "score"                     NUMERIC(4,3) NOT NULL DEFAULT 0.5, -- 최종 신뢰 점수 0~1
    "restriction_until"         TIMESTAMPTZ,                       -- 정책상 일시 제한 만료(NULL=제한 없음)
    "rule_version"              VARCHAR(32) NOT NULL,              -- 산출식 버전(가중치 추적)
    "updated_at"                TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "trust_score_pkey" PRIMARY KEY ("user_id")
);

ALTER TABLE "trust_score" ADD CONSTRAINT "trust_score_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "idx_trust_score_score" ON "trust_score" ("score");
CREATE INDEX "idx_trust_score_restriction" ON "trust_score" ("restriction_until")
    WHERE "restriction_until" IS NOT NULL;

-- ─────────────────────────── RiskSignal (03_IMPL §M7.2) ───────────────────────────
-- 사용자/공고 단위로 발생한 위험 신호 이력(append-only). resolved_at IS NULL = 활성.
CREATE TABLE "risk_signal" (
    "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id"      UUID NOT NULL,                       -- users 참조
    "job_id"       UUID,                                -- 공고 무관 신호는 NULL
    "type"         "RiskSignalType" NOT NULL,
    "severity"     "RiskSeverity" NOT NULL,
    "reason"       VARCHAR(64) NOT NULL,                -- 규칙 키(예: 'no_show', 'mobility_score_low')
    "detail_json"  JSONB,                               -- 산출 근거 스냅샷(점수, 임계값 등)
    "auto_action"  "RiskAutoAction" NOT NULL DEFAULT 'none',
    "rule_version" VARCHAR(32) NOT NULL,
    "resolved_at"  TIMESTAMPTZ,                         -- 신호 해소 시각(NULL=활성)
    "created_at"   TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "risk_signal_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "risk_signal" ADD CONSTRAINT "risk_signal_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "risk_signal" ADD CONSTRAINT "risk_signal_job_id_fkey"
    FOREIGN KEY ("job_id") REFERENCES "job" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 활성(미해소) 신호를 사용자별 최신순으로 빠르게 조회(하드필터/대시보드 read 모델).
CREATE INDEX "idx_risk_signal_user_active" ON "risk_signal" ("user_id", "created_at" DESC)
    WHERE "resolved_at" IS NULL;
CREATE INDEX "idx_risk_signal_job" ON "risk_signal" ("job_id");
CREATE INDEX "idx_risk_signal_severity" ON "risk_signal" ("severity", "type");
