# IMPLEMENTATION_NOTES — 변경 이력 (Changelog)

이 파일은 `CLAUDE.md` GR-1의 기본 문서다. **최신 항목을 맨 위에** 두고,
태그(`[feat]`/`[fix]`/`[test]`/`[docs]`/`[chore]`) + 변경 파일 경로 + 검증 결과를 적는다.
날짜는 절대 날짜로 기록한다.

---

## 2026-06-24

- `[feat]` **기관 대시보드 셸 리디자인 구현 (라이트/녹색).** `docs/대시보드 목업.dc.html` 기준으로 다크→라이트 테마 전환 + 공통 셸 재설계.
  - `apps/dashboard/src/app/globals.css`: 색 토큰 라이트/녹색 전면 교체(--bg `#eef1ed`, --accent `#0a7d2c` 등), 녹색 그라데이션 사이드바·브랜드 로고·이모지 내비·하단 카드·상단 바 갱신 pill·아바타 스타일, 카드 내 진행 막대(`.metric-bar`)·상태 톤(`.tone-warn/.tone-err`)·흐름 강조(`.flow-step.accent`) 추가. 기존 클래스명 전부 유지(페이지 호환).
  - `apps/dashboard/src/app/(protected)/layout.tsx`: 🌱 브랜드+"관제 센터", 이모지 내비 6종, 하단 카드(역할 라벨), 상단 바 갱신 pill+클라이언트 시계(30s)+중립 아바타("관"). ⚠️ 기관명/담당자 **실명은 백엔드 `/me` 미노출**이라 역할 라벨/중립 아바타로 대체(목업의 "○○시…/김주무관"은 미반영 — 실데이터 없음).
  - `apps/dashboard/src/components/ui.tsx`: `MetricCard`에 `tone`·`bar`(비율 진행 막대) 옵션 추가.
  - `apps/dashboard/src/app/(protected)/dashboard/page.tsx`: 개요 카드 비율 막대 + 노쇼율(주의)·고위험 알림(차단) 톤, 지급 흐름 녹색 강조.
  - 색 정합: `lib/format.ts` SEVERITY_META(정보 `#2a6fb0`/주의 `#9a6b00`/차단 `#c0392b`), 자동화·예산 막대(녹색/적색/보라 `#6a3fb0`/회색), 지도 핀·SVG 배경 라이트화.
  - **미구현(목표 설계 유지)**: 위험 상세 모달(목업 ⑦), 기관명/담당자 실명 표기.
  - 검증: `apps/dashboard` **build OK**(11 routes 컴파일) · **lint 0**(warnings/errors none). 브라우저 확인(dev :3001) — `/login` 라이트 테마 렌더, `/dashboard` 셸(사이드바 그라데이션·브랜드·이모지 내비·하단 카드·상단 pill `09:xx`·아바타·로그아웃) 목업과 일치(페이지 본문은 토큰만 주입한 상태라 인증 오류 표시 = 정상). 대시보드는 단위 테스트 스위트 없음(GR-2 웹앱 바 = build+lint).

- `[docs]` **대시보드 WIREFRAME 리디자인 반영 (선행 문서 작업).** `docs/대시보드 목업.dc.html`(UI/UX 리디자인)을 기준으로 `docs/WIREFRAME.md`의 기관 대시보드 섹션 갱신:
  - 섹션 인트로에 **비주얼 디자인 기준**(라이트 테마·녹색 액센트 `#0A7D2C`→`#075E22`·굵은 막대·큰 숫자·Pretendard·색 토큰) 추가.
  - **공통 셸** 재설계 — 녹색 그라데이션 사이드바(🌱 브랜드+부제 "관제 센터"·이모지 내비·하단 기관 푸터 카드), 상단 바(자동 갱신 pill·담당자 아바타·로그아웃). 현행 `layout.tsx`(텍스트 브랜드/내비)와의 **디자인 델타** 명시.
  - **개요** — 핵심 지표 10종 카드 내 진행 막대 + 노쇼율(주의)·고위험 알림(차단) 상태 색 강조, "오늘의 흐름" 큰 숫자 스트립 반영.
  - **사업 상세** — 상태 배지, 예산 누적 막대 범례 색 정정(기관 지원금 녹색/구인자 부담 보라 `#6A3FB0`/잔여 회색).
  - **자동화** — 단계별 확인율 막대 녹색으로 정정.
  - 신규 **위험 신호 상세 (모달/팝업)** 화면 추가(목업 ⑦) — 미구현 목표 설계로 표기(심각도 배지·상세 표·자동 조치 이력 타임라인·액션 버튼). 대시보드 뷰 9→10.
  - 비주얼 요소(이모지 내비·푸터 카드·갱신 pill·아바타·진행 막대·모달)는 **리디자인 목표**이며 셸 코드 추후 동기화 대상임을 문서에 명시(데이터·라우팅·a11y 골격은 코드와 일치).
  - 검증: 문서 변경만(소스 코드 build/test/lint 비대상).

## 2026-06-23 (문서 재구성)

- `[docs]` **문서 정리·재구성 (코드 영향 없음).**
  - 검증/버그 문서 3종(`E2E_VERIFICATION_REPORT.md`+`BUG_E2E_v1.md`+`BUG_INTEGRATION_v1.md`)을 단일 `docs/VERIFICATION.md`로 통합(BUG-001 중복 제거).
  - 스펙 문서 버전 접미사 제거(`_v1`/`_v3` + H1의 "v3.0") 후, 넘버링 접두사(`00_`~`05_`)까지 제거:
    `PRD.md`·`TRD.md`·`IMPLEMENTATION.md`·`ROADMAP.md`·`PLAN.md`·`BUILD_CONTEXT.md`. 전 문서·`CLAUDE.md` 문서지도·`apps/backend/docs/M9_OPERATIONS_HARDENING.md`의 상호참조 동기화.
  - 신규 `docs/WIREFRAME.md` — 실제 페이지 컴포넌트 기반 3개 앱(대시보드 9뷰/시니어 5뷰/구인자 7뷰) 전 페이지 레이아웃 와이어프레임.
  - PLAN+IMPLEMENTATION+ROADMAP 병합 타당성 검증(적대적 분석) → **분리 유지** 결론(merge_all 비추천: `PLAN §1.3` ADR 기각·273KB 코드 명세 혼입). 분석이 지목한 "PLAN→IMPL §9/§10 참조 결함"은 직접 검증 결과 **오탐**(문서레벨 §9/§10 실재)이라 미수정.
  - `CLAUDE.md GR-1`에 IMPLEMENTATION↔PLAN §5 drift 재동기화 규칙 추가.
  - 검증: docs/ 목록·잔존 넘버링 0건(레거시 `tmp/*_v2_*` 제외)·WIREFRAME 전 라우트 커버리지 확인. 소스 코드 변경 없음(build/test/lint 비대상).

## 2026-06-23

- `[feat]` **대시보드 dev 프로비저닝 시드 (완료)** — 대시보드 로그인 후 403("기관 데이터 접근 권한 없음")의 정정된 원인은
  토큰 버그가 아니라 **agency_admin 의 `agencyId` 미연결 + Agency/Program 시드 부재**(`docs/VERIFICATION.md` 2026-06-23 참조).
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
  - `apps/backend/src/modules/auth/auth.service.ts`: dev/test 환경 고정 OTP `000000`(IMPL §M1.8), 운영은 난수 유지.
  - 실 DB 통합 테스트로 발견·수정한 4건: Job geography NOT NULL 미기록, M5 스키마 드리프트, `open→filled` 불법 전이, 탑승 JWS `exp` 충돌.
    → `apps/backend/src/modules/job|mobility|attendance/*.repository.ts`(geography raw SQL), `prisma/schema.prisma`, `application.service.ts`, `boarding-token.service.ts`.
  - 신규 통합 테스트: `apps/backend/test/*.int-spec.ts`(실 PostGIS+Redis, 외부 Mock).
  - 기록: `docs/VERIFICATION.md`.
  - 검증: build OK · unit 494 pass · lint error 0 · `test:int` 12 pass(restart-safe) · 브라우저 OTP 로그인 E2E(senior) 통과.
  - 커밋: `895f8d1`, `1dfc8cc`.
  - ⚠️ 미해결: 대시보드(`apps/dashboard`) 로그인 후 `/dashboard`로 들어갔다가 `/login`으로 되튐 — 토큰 persist/read 타이밍 의심(프론트). 다음 작업 후보.

## 2026-06-21 ~ 06-23 — 마일스톤 M0~M9 구현 (요약)
> 상세 작업 분해는 `docs/IMPLEMENTATION.md`, 마일스톤별 커밋은 git log 참조.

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
- 환경: 클라이언트를 네이티브 Android → Next.js PWA로 전환(비즈니스 로직 서버사이드라 영향 없음). 상세 `docs/BUILD_CONTEXT.md`.
