# IMPLEMENTATION_NOTES — 변경 이력 (Changelog)

이 파일은 `CLAUDE.md` GR-1의 기본 문서다. **최신 항목을 맨 위에** 두고,
태그(`[feat]`/`[fix]`/`[test]`/`[docs]`/`[chore]`) + 변경 파일 경로 + 검증 결과를 적는다.
날짜는 절대 날짜로 기록한다.

---

## 2026-06-24 (구인자 리디자인 2단계 — 상세 5화면 리스타일 + 확인 모달 + 상태화면)

- `[feat]` **구인자 PWA 상세 화면 목업 룩 리스타일 + 드릴다운 prop 소비 + 공용 확인 모달 (`docs/구인자 앱 목업.dc.html` 기준).** 비즈니스 로직/API 호출/검증 메시지 보존, 비주얼·상태표현·모달·드릴다운 prop 소비만 변경(클라이언트 금액 계산 없음, 서버 계산값 그대로 표시).
  - `apps/employer-web/src/components/ConfirmModal.tsx` 신규: 공용 확인 모달(role=dialog·aria-modal·포커스 트랩·Esc 닫기·오버레이 클릭 닫기·파괴적 동작 적색 `.btn.danger-solid`). 표시 시 `navigator.vibrate` 햅틱.
  - `apps/employer-web/src/components/JobRecommendations.tsx`: 주입 `jobId` 자동 로드(폴링 유지), 폴 백은 ID 입력 폼. 공고 현황 카드(상태 배지·정원 진행바)·추천 후보 카드 리스트(순위 아바타·마스킹 이름·거리·점수·확정 배지)·자동 갱신 토글 목업 룩. 정원 충족🎉 배너, 후보 없음⏳ 빈상태. `onBack` 소비.
  - `apps/employer-web/src/components/CompletionConfirm.tsx`: 주입 `applicationId` 자동 출근 신호 조회(로직 유지), 폴백 입력. 신호 요약 카드(4막대)·메모·근무 완료 확인 모달. 상태화면: 검증 대기⏳·미출근⚠️·근무 확인 완료✅. `onBack` 소비.
  - `apps/employer-web/src/components/PayoutSummary.tsx`: 주입 `applicationId` 자동 미리보기(로직 유지), 폴백 입력. 내 부담액 강조 카드·split-bar·지급 상세. 근무 완료 전(400/409) 경고 카드 + '근무 확인하러 가기'. `onBack` 소비.
  - `apps/employer-web/src/components/JobPostForm.tsx`: 등록 완료/종료됨 상태를 목업 카드 룩(원형 아이콘 배지)으로. 공고 종료에 종료 확인 모달 적용.
  - `apps/employer-web/src/components/BusinessProfileForm.tsx`: 카드 헤딩/맵핀 스타일 목업 정렬(로컬 저장/readback 보존).
  - `apps/employer-web/src/app/globals.css`: 모달 보조 클래스(`.btn.danger-solid`, `.status-hero`, `.status-hero-icon`, `.detail-list`) 추가.
  - `apps/employer-web/src/app/page.tsx`: 폴백 분기에도 `onBack` 주입(목록 복귀 일관).
  - **검증 결과**: `apps/employer-web` `npm run build` OK(Compiled successfully, 타입체크 통과) · `npm run lint` "No ESLint warnings or errors". 백엔드 회귀 동시 확인: `nest build` exit 0 · `npx jest` 506 pass / 72 suites · lint error 0. (독립 재실행 증거, GR-1 ④)

## 2026-06-24 (구인자 목록 내비게이션 백엔드 API 구현)

- `[feat]` **`GET /v3/jobs/mine` + `GET /v3/jobs/{id}/workers` 백엔드 구현 (계약은 위 선행 문서대로).**
  - `apps/backend/src/modules/job/dto/job-summary.dto.ts` 신규: `JobSummaryDto`(id/title/workType/workDate/startTime/endTime/status/headcount/confirmedCount/appliedCount).
  - `apps/backend/src/modules/job/job.service.ts`: `listMine(actor)` 추가 — employer 본인 공고(`where employerId`)만, workDate desc → createdAt desc 정렬, application 카운트는 `groupBy({ by:[jobId,status] })` 1회 집계(없으면 0 디그레이드).
  - `apps/backend/src/modules/job/job.controller.ts`: `@Get('mine')`를 `@Get(':id')` **앞에** 선언(ParseUUIDPipe 가 'mine' 을 400 으로 막는 함정 회피). `@Roles('employer','system')`.
  - `apps/backend/src/modules/match/dto/job-workers.dto.ts` 신규: `JobWorker`(applicationId/seniorMaskedName/applicationStatus/proofStatus/verificationScore/confirmedAt) + `JobWorkersView`.
  - `apps/backend/src/modules/match/workers.service.ts` 신규: `WorkersService.forJob(jobId, actor)` — `assertVisible` 패턴 재사용(타인 403), application.status in (confirmed/completed/no_show) 만, confirmedAt asc, `maskKoreanName` PII 마스킹, WorkCompletionProof 없으면 proofStatus/verificationScore null.
  - `apps/backend/src/modules/match/match.controller.ts`: `@Get('jobs/:id/workers')` 추가(`@Roles('employer','agency_admin','system')`), `match.module.ts` 에 `WorkersService` 등록.
  - `apps/employer-web/src/lib/api.ts`: `JobSummary`·`listMyJobs()`·`JobWorker`·`getJobWorkers()` 추가(계약 1:1 미러, 기존 타입 재사용).
  - 단위 테스트: `job.service.spec.ts`(listMine), `workers.service.spec.ts` 신규(가시성 403·마스킹·proof null·상태 필터·정렬).
  - **검증 결과**: backend `npm run build` OK · `npx jest` 506 pass / 72 suites (신규 workers.service.spec 7 + job.service.spec listMine 5 포함) · `npm run lint` error 0 · `apps/employer-web` lint green.

## 2026-06-24 (구인자 리디자인 1단계 — 기반/셸/목록 프론트 구현)

- `[feat]` **구인자 PWA 셸·라이트/녹색 테마·목록 내비게이션 프론트 구현 (`docs/구인자 앱 목업.dc.html` 기준).**
  - `apps/employer-web/src/app/globals.css`: 라이트/녹색 토큰으로 전면 교체(앱배경 #F4F6F2·카드 #fff·녹색 #0A7D2C·상태색 6종). `prefers-color-scheme dark` 오버라이드 전부 제거(라이트 단일 캐논). 기존 클래스(.card .btn .field .icon-tile .chip .stepper .toggle .signal-* .payout-* .capacity* .cand-* .badge .status-badge .tabs .tab) 목업 룩으로 리스타일하며 클래스명 보존. 신규 클래스: `.bottom-nav`/`.bottom-nav-item`(+`.bn-emoji`/`.bn-label`), `.task-card`(+icon/body/title/sub/count[.warn]), `.list-item`/`.list-item-row`(+title/date/count), `.worker-row`(+avatar[.muted]/body/name/status[.ok|.info|.warn|.danger]/chevron), `.modal-overlay`/`.modal-sheet`/`.modal-title`/`.modal-desc`/`.modal-actions`, 상태 배지 색변형 `.badge-open|matching|filled|done|cancelled|warn`, 보조 `.empty-state*`/`.back-link`/`.btn.neutral`/`.btn.danger`.
  - `apps/employer-web/src/components/EmployerHome.tsx` 신규: 오늘 할 일 요약(`listMyJobs` 집계 → 확정 대기/근무 확인 대기/지급 대기 액션카드 + '새 공고 등록' CTA, 실패 시 CTA 유지 디그레이드).
  - `apps/employer-web/src/components/JobList.tsx` 신규: 내 공고 목록(`listMyJobs`, 상태 배지·확정 N/M·날짜, `onSelect(jobId)`, 선택 `filter` prop).
  - `apps/employer-web/src/components/WorkerList.tsx` 신규: 공고별 근무자(`getJobWorkers`, 마스킹 이름·상태·proof 배지, `onSelect(applicationId)`, 선택 `filter` prop).
  - `apps/employer-web/src/app/page.tsx`: 하단 고정 5탭바(role=navigation, aria-current, 큰 터치) 셸. 본문 padding-bottom 으로 탭바 높이 확보. 드릴다운 라우팅 상태(reco/confirm/payout 각 jobId/applicationId) + '← 목록' 뒤로가기 + 'ID 직접 입력' 폴백. post 탭은 EmployerHome 요약 ↔ JobPostForm 토글. 로그아웃은 사업장 탭. 인증 게이트 보존.
  - `apps/employer-web/src/components/{JobRecommendations,CompletionConfirm,PayoutSummary}.tsx`: 옵셔널 props 추가(JobRecommendations`{jobId?,onBack?}`, CompletionConfirm/PayoutSummary`{applicationId?,onBack?}`). 현재 무시(2단계가 본문 연동), 빌드 안전.
  - **검증 결과**: `apps/employer-web` `npm run build` OK(타입체크 포함) · `npm run lint` warning/error 0.

## 2026-06-24 (구인자 리디자인 — 문서 선행 완료, 코드 구현 대기)

- `[feat]` **구인자 앱 리디자인 + 목록 기반 내비게이션 (백엔드 목록 API 포함).** `docs/구인자 앱 목업.dc.html`(UI/UX 리디자인) 기준. GR-1 ① 문서 선행 완료:
  - **`docs/WIREFRAME.md` 구인자 섹션 전면 재작성** (504행~끝 대체): 비주얼 디자인 기준(색 토큰·라이트 테마·하단 탭바 스펙)·IA(목록→상세 드릴다운·ID 폴백 유지)·신규 화면 전체 추가 — 스플래시/네트워크오류/알림설정, 오늘 할 일 홈 요약, 내 공고 목록, 오늘 근무자 목록, 후보 확정 확인 모달, 근무 완료 확인 모달, 공고 종료 확인 모달, 정원충족/후보없음/검증대기/미출근/등록완료/종료됨 상태화면. 기존 5탭 화면(공고등록/추천·확정/근무확인/지급/사업장) 비주얼 토큰 반영.
  - **`docs/TRD.md` §7.3 구인자 공고 테이블 갱신**: `GET /v3/jobs/mine`·`GET /v3/jobs/{id}`·`GET /v3/jobs/{id}/workers` 행 추가. 라우트 순서 주의사항(mine→:id 선언 순서), `JobSummary`·`JobWorker` 스키마, 권한·정렬·PII 마스킹 명세 추가(§7.3.1·§7.3.2).
  - **`docs/IMPLEMENTATION.md` M2 §3.4 추가**: `GET /v3/jobs/mine` 엔드포인트 계약(라우트 선언 순서 규약·`JobSummaryDto`·`JobService.listMine`·N+1 금지). M4 §4.5 추가: `GET /v3/jobs/{id}/workers` 계약(`JobWorkerDto`·`assertVisible` 재사용·PII 마스킹·쿼리 구조·`employer-web/src/lib/api.ts` 클라이언트 인터페이스).
  - **`docs/PLAN.md` §5 M2·M4 개발 TODO 동기화**: `/mine` 라우트 순서 확인 항목, 내 공고 목록 프론트 화면, `/workers` DTO·서비스·테스트, 오늘 근무자 목록 프론트 화면, `api.ts` 인터페이스 항목 추가.
  - **백엔드 구현 예정(코드 미작성)**: `GET /v3/jobs/mine`(`job.controller.ts`, `JobService.listMine`), `GET /v3/jobs/{id}/workers`(`match.controller.ts`, `WorkersService`/형제 메서드), `JobSummaryDto`·`JobWorkerDto`, 단위 테스트.
  - **프론트 구현 예정(코드 미작성)**: `globals.css` 라이트/녹색 토큰 전면 교체; `lib/api.ts` `listMyJobs`/`getJobWorkers`·인터페이스; `page.tsx` 하단 5탭 셸 + 오늘 할 일 + 목록→상세 드릴다운; 5개 탭 리스타일 + 확인 모달 3종 + 상태화면 6종.
  - **검증 예정(코드 구현 후)**: backend `npm run build` 에러 0 · `npm test` 전부 통과 · `npm run lint` error 0 / `apps/employer-web` build + lint green. (GR-1 ④에서 실제 증거로 마무리)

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
