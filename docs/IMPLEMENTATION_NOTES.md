# IMPLEMENTATION_NOTES — 변경 이력 (Changelog)

이 파일은 `CLAUDE.md` GR-1의 기본 문서다. **최신 항목을 맨 위에** 두고,
태그(`[feat]`/`[fix]`/`[test]`/`[docs]`/`[chore]`) + 변경 파일 경로 + 검증 결과를 적는다.
날짜는 절대 날짜로 기록한다.

---

## 2026-06-23

- `[feat]` **대시보드 dev 프로비저닝 시드 (완료)** — 대시보드 로그인 후 403("기관 데이터 접근 권한 없음")의 정정된 원인은
  토큰 버그가 아니라 **agency_admin 의 `agencyId` 미연결 + Agency/Program 시드 부재**(`docs/BUG_E2E_v1.md` 2026-06-23 참조).
  `agencyId` 는 발급 시 access 토큰에 포함되므로 연결 후 **재로그인** 필요.
  변경: `apps/backend/prisma/seed-dev.ts` 신설(데모 Agency·B2GProgram upsert + dev agency_admin `010-5555-7777` 연결, 멱등),
  `apps/backend/package.json` 에 `seed:dev` 스크립트 추가.
  검증: `npm run seed:dev` 성공 → 재로그인 후 `GET /v3/dashboard/overview` **HTTP 200**(403 해소) →
  브라우저 UI 로그인(전화 010-5555-7777 / 코드 000000) → `/dashboard` 정상 렌더(되튐 없음, 개요·지표 10종·자동화·캐시 '히트').
  build OK · unit 494 pass · lint 0. ※ 로그인 가드/토큰 persist 는 정상이었음(되튐은 자동화 입력 아티팩트로 판명).

- `[docs]` `CLAUDE.md`, `docs/IMPLEMENTATION_NOTES.md` 신설 — 문서 우선(GR-1) 작업 규칙과 변경 이력 체계 도입.
  검증: 문서 변경(코드 영향 없음).

- `[fix]` `[test]` **실 DB·브라우저 동작 통합 검증 + 런타임 결함 수정.**
  - `apps/backend/src/main.ts`: 웹앱 오리진 CORS 허용(env `CORS_ORIGINS`). 브라우저 호출 차단 해소.
  - `apps/backend/src/modules/auth/auth.service.ts`: dev/test 환경 고정 OTP `000000`(03_IMPL §M1.8), 운영은 난수 유지.
  - 실 DB 통합 테스트로 발견·수정한 4건: Job geography NOT NULL 미기록, M5 스키마 드리프트, `open→filled` 불법 전이, 탑승 JWS `exp` 충돌.
    → `apps/backend/src/modules/job|mobility|attendance/*.repository.ts`(geography raw SQL), `prisma/schema.prisma`, `application.service.ts`, `boarding-token.service.ts`.
  - 신규 통합 테스트: `apps/backend/test/*.int-spec.ts`(실 PostGIS+Redis, 외부 Mock).
  - 기록: `docs/BUG_INTEGRATION_v1.md`, `docs/BUG_E2E_v1.md`, `docs/E2E_VERIFICATION_REPORT.md`.
  - 검증: build OK · unit 494 pass · lint error 0 · `test:int` 12 pass(restart-safe) · 브라우저 OTP 로그인 E2E(senior) 통과.
  - 커밋: `895f8d1`, `1dfc8cc`.
  - ⚠️ 미해결: 대시보드(`apps/dashboard`) 로그인 후 `/dashboard`로 들어갔다가 `/login`으로 되튐 — 토큰 persist/read 타이밍 의심(프론트). 다음 작업 후보.

## 2026-06-21 ~ 06-23 — 마일스톤 M0~M9 구현 (요약)
> 상세 작업 분해는 `docs/03_IMPLEMENTATION_v1.md`, 마일스톤별 커밋은 git log 참조.

- `[feat]` M0 프로젝트 기반 — 모노레포, NestJS 12 도메인 모듈, Prisma User+PostGIS, JWT/RBAC/throttler/로깅, OTel, `/v3/health`, 웹앱 3종 골격, CI. (`86391e3`)
- `[feat]` M1 인증·프로필·역할 — OTP(Mock)→JWT, RBAC 4역할, 프로필, 계좌 토큰화, AuditEvent. (`840d07f`)
- `[feat]` M2 공고 등록 — Job 스키마(geog), CRUD+close, 상태머신, 역할 가시성. (`2124a21`)
- `[feat]` M3 AI 음성 접수 — VoiceIntent, RuleBasedNLU, 슬롯 추출, 신뢰도 재확인, STT/TTS 포트. (`07ad6a1`)
- `[feat]` M4 자동 매칭 — 하드필터, 6종 점수, apply/confirm, 정원→filled (관통 1차). (`f1db54b`)
- `[feat]` M5 통근·출근 — JWS 탑승토큰, 지오펜스, 출근검증 점수, WorkCompletionProof. (`6b249ad`)
- `[feat]` M6 자동 지급·복지 — 룰 기반 계산, 멱등키, 상태머신, 재시도, 복지 위험. (`3905d17`)
- `[feat]` M7 신뢰·위험 룰엔진 — 신뢰점수, 위험신호 auto_action, M4 스텁 실구현 교체. (`116f0eb`)
- `[feat]` M8 기관 관제 대시보드 — MetricCalculator, 5엔드포인트, CSV/PDF 리포트, 6화면. (`6d9d803`)
- `[feat]` M9 예외·관측성 하드닝 — 감사 카탈로그, payload_hash, 실패 분류기, 재시도 엔진, 알림, OTel 지표. (`09ee2b0`)
- `[chore]` 테스트 파일 lint warning 정리(`no-explicit-any` 완화). (`afa5d1e`)
- 환경: 클라이언트를 네이티브 Android → Next.js PWA로 전환(비즈니스 로직 서버사이드라 영향 없음). 상세 `docs/00_BUILD_CONTEXT.md`.
