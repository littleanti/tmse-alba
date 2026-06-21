-- 틈새알바 v3 — M3 마이그레이션 (03_IMPL §M3.2)
-- VoiceIntent: 시니어 음성 접수 1건의 원문 텍스트 + 의도 분류 + 추출 슬롯 + 신뢰도.
-- PostGIS 불필요. JSONB 슬롯 컬럼 1개.
-- 음성 원본 비저장(TRD §9.1): raw_text 는 STT 텍스트(오디오 원본 아님).
-- 오디오 원본은 기본적으로 저장하지 않으며, 품질개선 동의 시에만 audio_stored=TRUE +
-- audio_ref(오브젝트 스토리지 키). chk_audio_ref_requires_consent 가 동의 없는 원본 참조를 차단.
-- (이 환경은 DB 가 없어 실행하지 않으나, 명세대로 파일을 둔다.)

-- CreateTable: VoiceIntent (M3 소유)
CREATE TABLE "voice_intent" (
    "id"                   UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id"              UUID NOT NULL,                                  -- M1 소유 users 참조
    "raw_text"             TEXT NOT NULL,                                  -- STT 결과 텍스트(음성 원본 아님)
    "intent_type"          VARCHAR(32) NOT NULL DEFAULT 'job_search',      -- job_search|check_schedule|check_payout|unknown
    "extracted_slots_json" JSONB NOT NULL DEFAULT '{}'::jsonb,             -- M3.3 ExtractedSlots 스키마
    "confidence"           NUMERIC(4,3) NOT NULL DEFAULT 0.000,            -- 0.000 ~ 1.000
    "needs_confirmation"   BOOLEAN NOT NULL DEFAULT FALSE,                 -- confidence < threshold 여부
    "nlu_provider"         VARCHAR(32) NOT NULL DEFAULT 'rule_based',      -- rule_based|cloud (폴백 추적)
    "audio_stored"         BOOLEAN NOT NULL DEFAULT FALSE,                 -- 품질개선 동의 시에만 TRUE
    "audio_ref"            TEXT,                                           -- 동의 저장 시 오브젝트 스토리지 키, 기본 NULL
    "created_at"           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voice_intent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_intent_type" CHECK ("intent_type" IN ('job_search','check_schedule','check_payout','unknown')),
    CONSTRAINT "chk_confidence" CHECK ("confidence" >= 0 AND "confidence" <= 1),
    CONSTRAINT "chk_audio_ref_requires_consent" CHECK ("audio_stored" = TRUE OR "audio_ref" IS NULL)
);

ALTER TABLE "voice_intent" ADD CONSTRAINT "voice_intent_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "idx_voice_intent_user_created" ON "voice_intent" ("user_id", "created_at" DESC);
CREATE INDEX "idx_voice_intent_needs_confirm" ON "voice_intent" ("needs_confirmation") WHERE "needs_confirmation" = TRUE;
CREATE INDEX "idx_voice_intent_slots_gin" ON "voice_intent" USING GIN ("extracted_slots_json");
