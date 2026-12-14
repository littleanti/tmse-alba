# LOG — 변경 이력 (Changelog)

이 파일은 `CLAUDE.md` GR-1의 기본 기록처다.

- 최신 항목을 **맨 위**에 둔다. `Dn`은 이 파일 안에서만 쓰는 일련번호(직전 최대 번호 + 1).
- 헤더: 착수 시 `## [Unreleased] — <작업일> · Dn. 제목` → github 푸시 커밋에서 `## [<푸시일>] — Dn. 제목`
  (작업일 ≠ 푸시일이면 `## [<푸시일>] — <작업일> · Dn. 제목`).
- 태그 `[feat]`/`[fix]`/`[test]`/`[docs]`/`[chore]`, 날짜는 항상 절대 날짜.
- **D1~D24는 2026-12-06에 옛 `docs/IMPLEMENTATION_NOTES.md`와 git 이력에서 이관한 항목**이다(D26).
  작업 단위 = 커밋 단위로 나눴고, 당시 규칙 번호(옛 GR-n·①~⑤)는 현행 `CLAUDE.md` 번호로 바꿔 적었다.
  원격 저장소는 2026-12-14에 처음 설정됐고(D27, `github.com/littleanti/tmse-alba`, public), 그 첫 푸시로 D1~D27이
  함께 `[2026-12-14]`로 릴리스됐다. 그래서 그 이전 항목의 실제 작업일은 헤더 tail의 날짜로 남아 있다.

---

## [2026-12-14] — D28. CI `webapps` job — 웹앱 workspace만 빌드

- `[fix]` · 2026-12-14 · 상태: `완료(미검증)` — 로컬 통과, 이 푸시의 CI 결과는 다음 커밋에서 확정(GR-1 검증 정책)
- **결과**: `ci.yml` `webapps` job의 build를 `npm run build --workspace apps/dashboard --workspace apps/senior-web --workspace apps/employer-web`로
  교체(+ 사유 주석). 계획과 달라진 점 없음.
- **검증**: 로컬(Windows) — 3개 웹앱 lint `✔ No ESLint warnings or errors` ×3 · build 성공 ×3(정적 페이지 dashboard 11 · senior-web 9 · employer-web 4).
  CI(Linux) — 푸시 후 확인 예정(최종 기준).
- **증상**: D27 푸시로 처음 돈 CI(run `49222897045`)에서 `backend` job은 통과, `webapps` job의 `npm run build --if-present` 단계가 실패.
- **원인**: `webapps` job이 루트 `build`(= `npm run build --workspaces`)를 호출해 `apps/backend`까지 빌드하는데,
  이 job에는 `prisma generate`가 없어 Prisma 클라이언트가 미생성 → `nest build`가 TS 에러 35건
  (`@prisma/client`에 `AuthStatus`·`UserRole`·`Prisma.sql` 없음, `PrismaService` ≠ `PrismaClient` 등)으로 중단.
  코드 결함이 아니라 CI 구성 결함이다. 백엔드 빌드에서 먼저 멈췄으므로 3개 웹앱 빌드는 CI에서 **한 번도 실행된 적이 없다**.
- **수정안(사용자 선택)**: `webapps` job의 build를 `apps/dashboard`·`apps/senior-web`·`apps/employer-web` 3개 workspace로 한정.
  백엔드 build/lint/test는 이미 `backend` job이 `prisma generate` 후 수행하므로 중복도 사라진다.
  `IMPLEMENTATION §9` 예시도 웹 job이 자기 앱만 빌드하는 구조라 명세와 일치하게 된다.
- **범위 밖**: `webapps` job의 lint도 루트(전 workspace)로 돌아 백엔드 lint가 중복되지만 통과 중이라 이번에는 손대지 않는다.
  Actions Node 20 deprecation 경고(`actions/checkout@v4`·`setup-node@v4`)도 별건.
- **검증 계획**: 로컬에서 3개 웹앱 `build`+`lint` green(GR-3 웹앱 기준) → 푸시 후 CI 두 job 모두 green 확인.
  *(GR-2 보강: 웹앱 빌드는 Linux CI에서 처음 돈다 — 로컬 Windows 빌드는 대소문자 경로 같은 Linux 전용 실패를 못 잡으므로
  **CI green을 최종 통과 기준**으로 삼는다. 웹앱은 `@tmse/*` 내부 의존이 없고 `packages/`도 없어 3개 한정 빌드로 빠지는 선행 빌드가 없다.)*
- **변경 파일**: `.github/workflows/ci.yml`, `docs/LOG.md`, `docs/PLAN.md`(M0 현황의 CI 문구).
- **문서 검토**:
  - PRD — 해당 없음: 요구·범위 무변경.
  - TRD — 해당 없음: 설계·계약 무변경.
  - IMPLEMENTATION — 해당 없음: `§9` CI 예시가 이미 웹 job = 해당 앱만 lint/build 구조다(이번 수정은 구현을 명세에 맞추는 것).
    `§9`의 pnpm·android job 표기는 기존 drift로 이번 범위 밖.
  - PLAN — 변경 예정: `§5 M0` 현황에 main 푸시 CI 결과를 반영. ✅ "CI가 PR에서 녹색"은 PR 실행 기준이라 체크하지 않는다.

## [2026-12-14] — D27. GitHub 공개 원격 등록 + 첫 푸시(릴리스 기점)

- `[chore]` · 2026-12-14 · 상태: `완료` (검증 비대상 — 원격 설정과 문서만 변경, 코드 무변경. 첫 CI 실행은 이 푸시에서 GitHub Actions가 수행)
- **착수 배경**: 사용자 요청 — `littleanti` 계정에 이 저장소를 **public**으로 등록하고 기존 커밋 히스토리(26커밋)를 그대로 올린다.
  원격이 처음 생기므로 이 푸시가 첫 릴리스 기점이 된다(`CLAUDE.md` GR-1 ⑥).
- **결과**: `https://github.com/littleanti/tmse-alba`(public) 생성 · `origin` = `git@github.com:littleanti/tmse-alba.git` 등록 ·
  기존 26커밋 + 이 커밋을 `main`에 그대로 푸시(히스토리 재작성 없음). 계획과 달라진 점 없음.
- **사전 점검(공개 전)**: 전 히스토리에서 시크릿 패턴(GitHub/AWS/Anthropic/Slack 토큰, private key)과 `.env` 실파일 커밋 여부를 검사 —
  검출 0건. 커밋된 env 파일은 `*.example`뿐이고 값은 dev 더미(`tmse_local_pw`, `dev-dummy-secret-change-me`)와 테스트용 JWT 시크릿뿐.
- **계획**: `gh repo create littleanti/tmse-alba --public` → `origin` 등록 → `main` 푸시(히스토리 보존, 재작성 없음).
  같은 푸시 커밋에서 D1~D27 헤더를 `[Unreleased]` → `[2026-12-14]`로 확정한다.
- **범위 밖**: 미추적 `docs/USER_GUIDE/`는 이번 커밋·푸시에 포함하지 않는다(사용자 요청 범위 아님).
- **변경 파일**: `docs/LOG.md`(D27 · D1~D27 헤더 `[2026-12-14]` 확정 · 도입부 "원격 미설정" 문구 정정), `docs/PLAN.md`(M0 현황 문구).
- **문서 검토**:
  - PRD — 해당 없음: 요구·범위·성공 기준 무변경.
  - TRD — 해당 없음: 설계·스키마·API 계약·구성값 무변경.
  - IMPLEMENTATION — 해당 없음: 마일스톤 작업 분해·코드·DDL 명세 무변경.
  - PLAN — 변경 예정: `§5 M0` 현황의 "CI가 PR에서 실행된 기록 없음(원격 미설정)"에서 "원격 미설정"이 사실이 아니게 된다.
    ✅ "CI가 PR에서 녹색"은 PR 실행 기준이라 이번 main 푸시로는 체크하지 않는다.

## [2026-12-14] — 2026-12-06 · D26. 기존 문서를 새 규칙에 맞게 정합화 — 이력 이관 · PLAN 상태 · BUILD_CONTEXT

- `[docs]` · 2026-12-06 · 상태: `완료` (검증 비대상 — 문서만 변경, 코드 무변경)
- **착수 배경**: D25로 `CLAUDE.md` 규칙 체계가 바뀌었으나 기존 문서는 옛 형식 그대로다 —
  변경 이력은 `IMPLEMENTATION_NOTES.md`에 날짜 묶음 형식으로 남아 있고, `PLAN §5` 체크박스 194개는 M0~M9 구현 후에도
  전부 `- [ ]`이며 Android·pnpm 등 실제와 다른 문구가 남아 있다. `BUILD_CONTEXT`도 "Docker 없음 → 실 DB 테스트 불가",
  `BUG_{M}_v{n}.md` 버그 루프처럼 현행 규칙·현실과 어긋난다. 사용자 요청: 바뀐 규칙 기준으로 문서 갱신 + 기존 내용도 새 형식으로 수정.
- **범위(사용자 선택: A+B)**:
  - A. 이력 이관 — `IMPLEMENTATION_NOTES.md` 전 항목 + git 커밋을 `LOG.md` D1~D24로 이관(커밋 단위, 작업일 순).
    옛 D1(CLAUDE.md 통합)은 D25로 재번호. 이관이 끝난 `IMPLEMENTATION_NOTES.md`는 삭제(git 이력에 보존).
  - B. `PLAN §5` 상태 정합화 — 항목별로 코드·테스트 근거를 대조해 근거가 있는 항목만 `- [x]`. 판정 기준:
    🔨 개발 항목 = 구현 코드 존재, ✅ 검증 체크 = 단위/통합 테스트 또는 `VERIFICATION.md` 기록 존재.
    staging 시연·KPI 실측·데모 영상·PITR 리허설처럼 근거가 없는 항목은 `- [ ]` 유지. 모든 항목이 닫힌 마일스톤만 `✅ 완료 (날짜)`.
    네이티브 Android·pnpm/Turborepo 등 `BUILD_CONTEXT`가 의도적으로 바꾼 항목은 실제 구현 기준으로 문구 정정.
- **변경 파일(예정)**: `docs/LOG.md`(이관·재번호), `docs/IMPLEMENTATION_NOTES.md`(삭제), `CLAUDE.md`(문서 지도에서 NOTES 행 제거),
  `docs/PLAN.md`(§5 체크·문구·마일스톤 상태줄, §12.3 버전 행), `docs/BUILD_CONTEXT.md`(실 DB 환경·버그 루프·DoD 서술 정정).
- **문서 검토**:
  - PRD 해당 없음 — 제품 요구·범위·성공 기준 변경 없음.
  - TRD 해당 없음 — 설계·스키마·API 계약 변경 없음.
  - IMPLEMENTATION 해당 없음 — 작업 분해 변경 없음. 네이티브 앱 서술은 `BUILD_CONTEXT §2`가 웹앱으로 조정하는 구조라 이번 범위 밖.
    → *착수 후 정정: M5 데모 서술 1줄 변경(아래 Second Look)*
  - PLAN 변경 예정 — §5 체크 상태·옛 문구 정합화(위 B).
- **Second Look(②)**: (1) `PLAN` 문구를 웹앱 기준으로 바꾸면 `IMPLEMENTATION`(네이티브 서술)과 어긋난다 → 정정한 항목에
  `(BUILD_CONTEXT §2)` 근거 표기를 붙여 의도된 차이임을 남긴다. (2) 대조는 에이전트 보고에 기대므로, `- [x]` 판정은 근거 경로가
  있는 항목만 반영하고 애매(PARTIAL)하면 `- [ ]`로 둔다.
  - **착수 후 정정**: 대조 중 `IMPLEMENTATION.md` M5 데모 서술("QR 누락 + 지오펜스만 → pending_auto_retry")이 같은 문서 §10 T3/T4 표·코드와
    모순됨을 발견 → IMPLEMENTATION을 `해당 없음`에서 **변경(1줄 정정)**으로 바꿨다. `BUILD_CONTEXT §2`의 "지오펜스는 서버 `ST_DWithin`"도
    실제(출근·도착 판정은 haversine)와 달라 함께 정정.
- **결과(⑤)**:
  - A. `LOG.md`에 D1~D24 이관(커밋 25개 ↔ D1~D25 1:1, 커밋 1개에 여러 NOTES 항목이 묶인 D19·D21·D22는 하위 절로 합침). 옛 D1 → D25.
    `IMPLEMENTATION_NOTES.md` 삭제, `CLAUDE.md` 문서 지도·GR-3 환경 절차 참조(`BUILD_CONTEXT §5`) 갱신.
  - B. `PLAN §5` 194개 대조(병렬 에이전트 4개, 근거는 직접 재확인): **🔨 106/132 · ✅ 20/62 `[x]`**. 문구 정정 19개(*D26 정정* 표기),
    마일스톤 골 문장 3곳(M0 "4개 클라이언트", M5 QR 누락 경계, M6 BullMQ) 정정, 마일스톤별 `현황` 줄 + §5 체크 기준 + §12.3 v3.1 행 추가.
    모든 항목이 닫힌 마일스톤이 없어 `✅ 완료` 표기는 없음. 런타임에서 호출되지 않는 로직(M5 미탑승 감지, M7 안전 알림)은 단위 테스트가 있어도 `[ ]`.
  - `BUILD_CONTEXT.md`: 제목 번호 제거, Docker/실 DB 환경(§1·§5 — PATH·Redis 16379·`test:int`·`seed:dev`), Turborepo 미사용·`infra/`, §6 검증 기준은 `CLAUDE.md` GR-3로 일원화,
    §7 버그 루프(`BUG_{M}_v{n}.md`)를 GR-1 버그 조사 예외 + `VERIFICATION.md`로 교체, §2 지오펜스 서술 정정.
- **변경 파일**: `docs/LOG.md`, `docs/IMPLEMENTATION_NOTES.md`(삭제), `CLAUDE.md`, `docs/PLAN.md`, `docs/BUILD_CONTEXT.md`, `docs/IMPLEMENTATION.md`(1줄),
  `apps/backend/README.md`("Docker 없음" 메모 → 단위/실 DB 테스트 안내, 착수 시 예정에 없던 잔존 서술).
- **대조 중 발견한 코드 결함 — 후속 작업 후보(이번 범위 밖, 코드 미수정)**:
  1. **정원 초과 가능** — `match/application.service.ts` confirm이 트랜잭션 안에서 Job을 `findUnique`할 뿐 `FOR UPDATE` 행 잠금이 주석뿐 → 동시 확정 시 headcount 초과.
  2. **노쇼 1회로 매칭 전면 차단** — `trust/risk-signal.repository.ts` `hasActiveBlock(userId, null)`이 `jobId == null`이면 공고 한정 block 신호까지 매칭 → `trust.port.impl.ts` 주석의 의도(공고 무관 신호만)와 반대.
  3. **노쇼가 신뢰 점수·노쇼율에 반영 안 됨** — Application을 `no_show`로 바꾸는 코드가 없고 `attendance.no_show` 이벤트도 발행되지 않음.
  4. **M9 엔드포인트 이중 접두사** — `main.ts` 전역 `v3` + `automation/audit/observability` 컨트롤러의 `'v3/…'` → 실제 경로 `/v3/v3/…`.
  5. **verified→지급 미연결** — `attendance.module.ts` `PAYOUT_TRIGGER_PORT`가 아직 `StubPayoutTriggerAdapter`(M6 교체 누락).
  6. **대시보드 캐시 무효화 안 됨** — 구독은 `payout.paid`, 발행은 `payout.succeeded`. 롤업 스케줄러 `start()`는 로그만 남기고 타이머 없음.
  7. confirm 시 룰 재검증(422) 미구현, `recordArrival`·`onBoardingTimeout` 호출 경로 없음, OTP 저장소가 InMemory 클라이언트로 구동.

## [2026-12-14] — 2026-12-06 · D25. CLAUDE.md 통합 — 원본 규칙 + `CLAUDE copy.md` 규칙 체계 병합

- `[docs]` · 2026-12-06 · 상태: `완료` (검증 비대상 — 규칙 문서만 변경, 코드 무변경) · 커밋 `48617ac`
- **배경**: 루트에 `CLAUDE.md`(프로젝트 전용, git 추적)와 `CLAUDE copy.md`(범용 템플릿, 미추적) 두 규칙 문서가 공존해
  어느 쪽이 유효한지 모호했다. 하나로 통합한다.
- **결정(사용자 선택)**:
  - 변경 이력 문서: `IMPLEMENTATION_NOTES.md` → **`LOG.md`로 전환**(`Dn` 번호 + push 날짜 릴리스 헤더).
  - 검증 정책: 매 작업 검증 → **선별 검증**(마일스톤·커밋 직전·회귀 위험·요청 시). `완료(미검증)` 상태 허용.
  - 푸시: 사용자 요청 시 → **작업마다 커밋+푸시**(원격 설정 시).
  - copy에서 도입: Second Look(GR-2) · 적용 대상/제외 기준 · 문서별 착수/완료 표 · "바로 해줘"여도 ①② 생략 불가.
- **유지(원본에서 이관)**: 프로젝트 소개, 검증 통과 기준(DoD → GR-3), 환경·아키텍처 제약(→ GR-4), 커밋 규약(→ GR-5),
  IMPLEMENTATION↔PLAN drift 방지, 버그 조사 예외, 문서 지도, i18n·스크래치 규약.
- **통합 시 조정**: copy의 "네 문서(PRD·TRD·PLAN·LOG)"에 이 프로젝트의 구현 단일 진실원천인 `IMPLEMENTATION.md`를 더해
  **핵심 5문서**로 정의. 기타 문서(ROADMAP·BUILD_CONTEXT·WIREFRAME·VERIFICATION)는 바뀔 때만 갱신.
- **변경 파일**: `CLAUDE.md`(재작성), `docs/LOG.md`(신규), `docs/IMPLEMENTATION_NOTES.md`(보관 안내 헤더),
  `CLAUDE copy.md`(삭제 — 미추적 파일이라 git 이력에는 남지 않음).
- **문서 검토**: PRD·TRD·IMPLEMENTATION·PLAN 모두 해당 없음 — 규칙 문서만 변경.
- **정정(D26)**: 작성 당시 번호는 D1이었으나, D26에서 옛 이력을 D1~D24로 이관하면서 D25로 재번호했다.

## [2026-12-14] — 2026-06-24 · D24. 입력 중 자동 하이픈 — 휴대폰·사업자등록번호

- `[feat]` · 2026-06-24 · 상태: `완료` · 커밋 `f00bcbd`
- **내용**: placeholder 예시에 하이픈이 있는 입력창에서 타이핑하면 숫자만 추출해 자리 구분 하이픈을 자동 삽입.
  - 휴대폰(3-4-4, 최대 11자리, `formatPhone`): `apps/senior-web/src/components/AuthFlow.tsx`, `apps/employer-web/src/components/EmployerAuthFlow.tsx`, `apps/dashboard/src/app/(auth)/login/page.tsx`. 백엔드 `normalizePhone`이 E.164(`+8210…`)로 정규화하므로 하이픈 유무가 동일 사용자로 매핑 — 무해(기존 계정·검증 영향 없음).
  - 사업자등록번호(3-2-5, 최대 10자리, `formatBizRegNo`): `apps/employer-web/src/components/BusinessProfileForm.tsx`.
  - **제외**: Application ID(UUID) 입력 — `apps/senior-web/src/components/CommuteFlow.tsx`, `apps/employer-web/src/components/CompletionConfirm.tsx`. placeholder `a1b2c3d4-…`의 하이픈은 식별자 일부(붙여넣기 대상)라 자동 삽입 시 정상 입력이 손상되므로 적용하지 않음.
- **검증**: senior-web·employer-web·dashboard 모두 `npm run build` Compiled successfully · `npm run lint` "No ESLint warnings or errors". 백엔드 변경 없음(`normalizePhone`이 하이픈 제거 정규화 → OTP 흐름 무영향).

## [2026-12-14] — 2026-06-24 · D23. 구인자 프로필 쓰기 엔드포인트 `PUT /v3/me/employer-profile` + 사업장 정보 폼 서버 연동

- `[feat]` · 2026-06-24 · 상태: `완료` · 커밋 `316bb13`
- **배경**: `POST /v3/jobs`가 `EmployerProfile` 존재를 요구(`job.service.ts`)하나 OTP 가입은 프로필을 만들지 않고 쓰기 엔드포인트도 없어,
  신규 구인자는 항상 403("권한이 없습니다")으로 공고 등록 불가였다. 기존 `PUT /v3/me/senior-profile` 패턴을 미러해 해소(옵션 2).
- **백엔드**: `me.controller.ts`에 `@Put('employer-profile')` `@Roles('employer')` → `ProfileService.upsertEmployerProfile(userId, dto)`
  (upsert + 첫 저장 시 pending→verified + audit `me.employer_profile.updated`). `dto/update-employer-profile.dto.ts` 신규
  (businessName 필수 1..120·businessRegNo?·bizType?·defaultSiteLat?(@IsLatitude)·defaultSiteLng?(@IsLongitude)·payoutMethod?(@IsIn bank_transfer|prepaid|agency_settle)).
  `getMe`는 이미 employerProfile 반환(변경 없음). 단위 테스트 3케이스(생성+전이/부분갱신/businessName-only).
- **프론트(`apps/employer-web`)**: `lib/api.ts` `updateEmployerProfile()` 추가. `BusinessProfileForm.tsx` 저장 시 서버 PUT → `GET /v3/me` readback(로컬 보관은 프리필 캐시로 유지).
- **문서**: TRD M1 me 엔드포인트 표 · IMPLEMENTATION M1 §4.5/§6.6 · PLAN §5 · WIREFRAME 사업장 정보 탭(로컬→서버 쓰기).
- **부수 효과**: 구인자가 사업장 정보를 저장하면 EmployerProfile이 생성되어 공고 등록 403이 해소됨.
- **검증**(독립 재실행): backend `nest build` exit 0 · `npx jest` 521 pass / 73 suites · lint error 0; `apps/employer-web` build Compiled successfully · lint clean.
  백엔드 재빌드+재기동 후 `PUT /v3/me/employer-profile` → 401(라우트 라이브) 확인.

## [2026-12-14] — 2026-06-24 · D22. 시니어 앱 리디자인(방향 A 라이트/녹색) + 내 일정·취소 API

- `[docs]` `[feat]` · 2026-06-24 · 상태: `완료` · 커밋 `0a3cfec`
- **기준**: `docs/시니어 앱 목업.dc.html`(방향 A 채택). 블루(#0b5cab)→녹색(#0A7D2C) 하우스 테마로 통일.
- **문서 선행**: `docs/WIREFRAME.md` 시니어 섹션 전면 재작성(블루→라이트/녹색 테마·홈 허브·새 화면/모달/상태화면·접근성 보존 원칙),
  `docs/TRD.md` §7.2.1/§7.2.2 · `docs/IMPLEMENTATION.md` M4에 신규 엔드포인트 계약 추가, `PLAN §5` 동기화.
- **백엔드(신규 API)**:
  - `GET /v3/me/applications`(내 일정) — `dto/schedule.dto.ts`(ScheduleJob/ScheduleItem/ScheduleListView), `schedule.service.ts`(본인 applied/confirmed `application.findMany` → jobId 모아 `job.findMany` 1회 메모리 매핑, N+1 금지, workDate asc→startTime asc), `schedule.controller.ts`(`@Get('me/applications')` `@Roles('senior')`).
  - `POST /v3/applications/{id}/cancel`(시니어 본인 취소) — `dto/cancel.dto.ts`(reason 선택 maxLen 120), `application.service.ts` `cancel()`(404 / 본인 아님 403 / `decideApplicationTransition` noop→멱등 200 / no_show·completed→409 / ok→status=cancelled·cancelReason='senior_cancel'·closedAt + audit 'application.cancelled' + event publish; 상태머신 재정의 없이 재사용), `application.controller.ts` `@Post('applications/:id/cancel')` `@HttpCode(200)` `@Roles('senior')`.
  - `match.module.ts`에 ScheduleController/ScheduleService 등록. 단위 테스트(schedule 5 / cancel 7 케이스).
- **프론트 1단계(테마/홈/일정/취소 기반)**: `globals.css` 방향 A retoken(`:root` 라이트 토큰·카드 토큰, 다크모드 동등 고대비 재정의,
  `:root[data-contrast='high']` AAA override·`:root font-size:20px`·`prefers-reduced-motion` 보존). 기존 클래스명 보존 + 목업 룩 리스타일,
  신규 클래스(`.home-hero*`·`.home-cta*`·`.home-row*`·`.schedule-card*`·`.status-badge`·`.modal-*`·`.reason-chip-group`·`.toast*`·`.state-hero*`·`.touch-btn.danger`).
  `lib/api.ts` `ScheduleItem`·`listMySchedule()`·`cancelApplication()`. 신규 `/schedule` 라우트 + `ScheduleList.tsx`(확정✓/자리확인중⏳ 배지·확정→`/commute?applicationId=` CTA·취소 모달·사유칩·toast·aria-live)
  + `ConfirmModal.tsx`(role=dialog·aria-modal·포커스트랩·Esc/오버레이 닫기·destructive 적색·vibrate). 홈 허브-앤-스포크 리디자인(인증게이트·`restoreA11y`·`HealthButton` 보존).
- **프론트 2단계(상세 화면 리스타일)**: 음성/매칭/통근/지갑/설정/인증 화면을 방향 A 룩으로. 비즈니스 로직·API·검증 메시지·접근성(고대비·글꼴배율·TTS·ARIA·aria-live·reduced-motion·큰 터치)·서버 계산 금액 보존, 1단계 컴포넌트 재사용.
  `MatchFlow.tsx`(신청 확인 ConfirmModal·검색중 스피너·빈결과/신청완료 state-hero), `VoiceCapture.tsx`(TTS 헤더 카드·말해보세요 카드), `CommuteFlow.tsx`(`?applicationId=` 자동 채움·탑승확인/근처아님(맵 스텁)/검증안됨(상담연결)),
  `WalletFlow.tsx`, `AuthFlow.tsx`(카운트다운 warn 색), `layout.tsx`(themeColor `#0A7D2C`), 신규 `app/loading.tsx`(스플래시 🌱). 허브-앤-스포크(라우트+← 뒤로) 유지(하단탭 아님).
- **검증**(독립 재실행): backend `nest build` exit 0 · `npx jest` 518 pass / 73 suites · lint error/warning 0;
  `apps/senior-web` build Compiled successfully(6 라우트, `/schedule` 5.04 kB) · lint clean. 접근성 훅(`font-size:20px`·`data-contrast='high'`·reduced-motion·dark) grep으로 보존 확인.

## [2026-12-14] — 2026-06-24 · D21. 구인자 앱 리디자인(라이트/녹색) + 목록 내비게이션 API

- `[docs]` `[feat]` · 2026-06-24 · 상태: `완료` · 커밋 `bdaf22d`
- **기준**: `docs/구인자 앱 목업.dc.html`.
- **문서 선행**:
  - `docs/WIREFRAME.md` 구인자 섹션 전면 재작성 — 비주얼 기준(색 토큰·라이트 테마·하단 탭바), IA(목록→상세 드릴다운·ID 폴백 유지),
    신규 화면(스플래시/네트워크오류/알림설정, 오늘 할 일 홈, 내 공고 목록, 오늘 근무자 목록, 확인 모달 3종, 상태화면 6종).
  - `docs/TRD.md` §7.3에 `GET /v3/jobs/mine`·`GET /v3/jobs/{id}`·`GET /v3/jobs/{id}/workers` 행 + 라우트 순서 주의·`JobSummary`·`JobWorker` 스키마·권한·정렬·PII 마스킹(§7.3.1·§7.3.2).
  - `docs/IMPLEMENTATION.md` M2 §3.4(`/mine` 계약·라우트 선언 순서·N+1 금지), M4 §4.5(`/workers` 계약·`assertVisible` 재사용·PII 마스킹·클라이언트 인터페이스).
  - `docs/PLAN.md` §5 M2·M4 개발 TODO 동기화.
- **백엔드(목록 API)**:
  - `job/dto/job-summary.dto.ts` 신규. `job.service.ts` `listMine(actor)` — 본인 공고만, workDate desc→createdAt desc, `groupBy({ by:[jobId,status] })` 1회 집계.
    `job.controller.ts` `@Get('mine')`을 `@Get(':id')` **앞에** 선언(ParseUUIDPipe가 'mine'을 400으로 막는 함정 회피), `@Roles('employer','system')`.
  - `match/dto/job-workers.dto.ts` + `workers.service.ts` 신규 — `forJob(jobId, actor)`: `assertVisible` 재사용(타인 403), confirmed/completed/no_show만, confirmedAt asc, `maskKoreanName`, proof 없으면 null.
    `match.controller.ts` `@Get('jobs/:id/workers')`(`@Roles('employer','agency_admin','system')`), `match.module.ts` 등록.
  - 단위 테스트: `job.service.spec.ts`(listMine 5), `workers.service.spec.ts` 신규(가시성 403·마스킹·proof null·상태 필터·정렬).
- **프론트 1단계(셸·테마·목록)**: `globals.css` 라이트/녹색 토큰 전면 교체(다크 오버라이드 제거, 기존 클래스명 보존 + 하단탭/카드/배지/모달 등 신규 클래스).
  `EmployerHome.tsx`(오늘 할 일 요약), `JobList.tsx`(내 공고 목록), `WorkerList.tsx`(공고별 근무자) 신규. `page.tsx` 하단 고정 5탭 셸(role=navigation·aria-current) + 드릴다운 라우팅 + '← 목록' + 'ID 직접 입력' 폴백. `lib/api.ts` `listMyJobs`/`getJobWorkers`.
- **프론트 2단계(상세 5화면)**: 공용 `ConfirmModal.tsx`(role=dialog·포커스 트랩·Esc·`.btn.danger-solid`·vibrate). `JobRecommendations`(주입 jobId 자동 로드·정원 진행바·정원충족🎉/후보없음⏳),
  `CompletionConfirm`(신호 요약 4막대·근무 완료 확인 모달·검증대기/미출근/완료 상태화면), `PayoutSummary`(내 부담액 카드·split-bar·근무 완료 전 경고), `JobPostForm`(등록완료/종료됨 카드·종료 확인 모달), `BusinessProfileForm`(카드 스타일). 비즈니스 로직·서버 계산값 보존.
- **검증**(독립 재실행): backend `nest build` exit 0 · `npx jest` 506 pass / 72 suites · lint error 0; `apps/employer-web` build OK(타입체크 포함) · lint 0.

## [2026-12-14] — 2026-06-24 · D20. `.claude/` 하니스 상태 gitignore

- `[chore]` · 2026-06-24 · 상태: `완료` · 커밋 `42efaa5`
- **내용**: `.claude/`(Claude Code 세션/하니스 상태, 머신 로컬)를 버전관리에서 제외. 이미 추적되던 `scheduled_tasks.lock`은 working tree는 유지하고 인덱스에서만 제거.
- **검증**: 비대상(설정 파일만 변경).

## [2026-12-14] — 2026-06-24 · D19. 기관 대시보드 리디자인 — WIREFRAME 반영 + 셸 라이트/녹색 구현

- `[docs]` `[feat]` · 2026-06-24 · 상태: `완료` · 커밋 `6860981`
- **기준**: `docs/대시보드 목업.dc.html`. 다크→라이트 테마 전환 + 공통 셸 재설계.
- **문서 선행(`docs/WIREFRAME.md` 대시보드 섹션)**: 비주얼 기준(라이트·녹색 `#0A7D2C`→`#075E22`·Pretendard·색 토큰), 공통 셸(녹색 그라데이션 사이드바·🌱 브랜드·이모지 내비·하단 기관 카드·상단 갱신 pill·아바타),
  개요(지표 카드 진행 막대·노쇼율/고위험 상태 색), 사업 상세(예산 막대 범례 색 정정), 자동화(확인율 막대 녹색), 신규 위험 신호 상세 모달(목업 ⑦, 미구현 목표 설계). 대시보드 뷰 9→10.
- **구현**: `apps/dashboard/src/app/globals.css`(라이트/녹색 토큰 전면 교체·사이드바/pill/아바타·`.metric-bar`·`.tone-warn/.tone-err`·`.flow-step.accent`, 기존 클래스명 유지),
  `(protected)/layout.tsx`(🌱 브랜드+"관제 센터"·이모지 내비 6종·역할 라벨 카드·갱신 pill+시계(30s)+중립 아바타), `components/ui.tsx`(`MetricCard` tone·bar), `dashboard/page.tsx`(개요 비율 막대·톤),
  `lib/format.ts` SEVERITY_META·자동화/예산 막대·지도 핀 색 라이트화.
- **미구현(목표 설계 유지)**: 위험 상세 모달(목업 ⑦), 기관명/담당자 실명 표기(백엔드 `/me` 미노출 → 역할 라벨/중립 아바타로 대체).
- **검증**: `apps/dashboard` build OK(11 routes) · lint 0. 브라우저(dev :3001) — `/login` 라이트 렌더, `/dashboard` 셸 목업 일치. 대시보드는 단위 테스트 스위트 없음(GR-3 웹앱 기준 = build+lint).

## [2026-12-14] — 2026-06-23 · D18. 문서 정리·재구성 — 버전/넘버링 접미사 제거, 검증·버그 문서 통합

- `[docs]` · 2026-06-23 · 상태: `완료` · 커밋 `b9dbd6f`(2026-06-24 커밋)
- **내용**(코드 영향 없음):
  - 검증/버그 문서 3종(`E2E_VERIFICATION_REPORT.md`+`BUG_E2E_v1.md`+`BUG_INTEGRATION_v1.md`)을 단일 `docs/VERIFICATION.md`로 통합(BUG-001 중복 제거).
  - 스펙 문서 버전 접미사(`_v1`/`_v3`, H1의 "v3.0")와 넘버링 접두사(`00_`~`05_`) 제거: `PRD.md`·`TRD.md`·`IMPLEMENTATION.md`·`ROADMAP.md`·`PLAN.md`·`BUILD_CONTEXT.md`.
    전 문서·`CLAUDE.md` 문서지도·`apps/backend/docs/M9_OPERATIONS_HARDENING.md` 상호참조 동기화.
  - 신규 `docs/WIREFRAME.md` — 실제 페이지 컴포넌트 기반 3개 앱(대시보드 9뷰/시니어 5뷰/구인자 7뷰) 와이어프레임(파일은 `6860981`에 함께 커밋됨).
  - 디자인 목업 3종(`*.dc.html`) 추가.
  - PLAN+IMPLEMENTATION+ROADMAP 병합 타당성 검증(적대적 분석) → **분리 유지** 결론(`PLAN §1.3` ADR 기각·273KB 코드 명세 혼입). "PLAN→IMPL §9/§10 참조 결함" 지적은 직접 검증 결과 **오탐**이라 미수정.
  - `CLAUDE.md`에 IMPLEMENTATION↔PLAN §5 drift 재동기화 규칙 추가.
- **검증**: docs/ 목록·잔존 넘버링 0건·WIREFRAME 전 라우트 커버리지 확인. 소스 코드 변경 없음(build/test/lint 비대상).

## [2026-12-14] — 2026-06-23 · D17. 대시보드 dev 프로비저닝 시드

- `[feat]` · 2026-06-23 · 상태: `완료` · 커밋 `b84bdf8`
- **배경(정정된 원인)**: 대시보드 로그인 후 403("기관 데이터 접근 권한 없음")은 토큰 버그가 아니라 **agency_admin의 `agencyId` 미연결 + Agency/Program 시드 부재**
  (`docs/VERIFICATION.md` 2026-06-23). `agencyId`는 발급 시 access 토큰에 포함되므로 연결 후 **재로그인** 필요.
  D15에서 미해결로 남긴 "로그인 후 되튐"은 자동화 입력 아티팩트로 판명(가드/토큰 persist 정상).
- **변경**: `apps/backend/prisma/seed-dev.ts` 신설(데모 Agency·B2GProgram upsert + dev agency_admin `010-5555-7777` 연결, 멱등), `apps/backend/package.json` `seed:dev` 스크립트.
- **검증**: `npm run seed:dev` 성공 → 재로그인 후 `GET /v3/dashboard/overview` **HTTP 200**(403 해소) → 브라우저 UI 로그인(010-5555-7777 / 000000) → `/dashboard` 정상 렌더(개요·지표 10종·자동화·캐시 '히트').
  build OK · unit 494 pass · lint 0.

## [2026-12-14] — 2026-06-23 · D16. 작업 규칙(`CLAUDE.md`)·변경 이력(`IMPLEMENTATION_NOTES.md`) 신설

- `[docs]` · 2026-06-23 · 상태: `완료` · 커밋 `cc3157b`
- **내용**: 문서 우선 작업 규칙(docs-driven loop)·검증 기준·환경 제약·커밋 규약을 담은 `CLAUDE.md`와 변경 이력 문서 `IMPLEMENTATION_NOTES.md` 도입.
  변경 이력에 M0~M9와 최근 CORS/OTP/통합/E2E 작업을 시드. (D25에서 규칙 체계 통합, D26에서 이력을 이 `LOG.md`로 이관.)
- **검증**: 비대상(문서 변경, 코드 영향 없음).

## [2026-12-14] — 2026-06-23 · D15. CORS 허용·dev 고정 OTP + 브라우저 E2E 검증

- `[fix]` `[chore]` · 2026-06-23 · 상태: `완료` · 커밋 `1dfc8cc`
- **수정(런타임 차단 요소)**:
  - `apps/backend/src/main.ts`: 웹앱 오리진 CORS 허용(env `CORS_ORIGINS`) — 브라우저 호출 차단 해소.
  - `apps/backend/src/modules/auth/auth.service.ts`: dev/test 환경 고정 OTP `000000`(IMPL §M1.8), 운영은 난수 유지.
- **검증**: build + unit 494 + lint green. 브라우저 E2E(Chrome MCP, 실 backend+PostGIS+Redis, 외부 Mock) — 웹앱 3종 렌더·앱 오리진 콘솔 에러 0·실 백엔드 연동(health·voice NLU·job POST 201·dashboard 200), senior OTP 로그인 E2E 통과.
  기록: 당시 `docs/E2E_VERIFICATION_REPORT.md`·`docs/BUG_E2E_v1.md`(D18에서 `docs/VERIFICATION.md`로 통합).
- ⚠️ 당시 미해결: 대시보드 로그인 후 `/dashboard`→`/login` 되튐 → D17에서 원인 정정·해소.

## [2026-12-14] — 2026-06-23 · D14. 실 DB(PostGIS+Redis) 통합 검증 + 실 DB 결함 4건 수정

- `[test]` `[fix]` · 2026-06-23 · 상태: `완료` · 커밋 `895f8d1`
- **내용**: 실 PostgreSQL16+PostGIS3.4 + Redis(docker compose) 기동, 마이그레이션 10종 적용, 실 DB 통합 테스트 `apps/backend/test/*.int-spec.ts`(12건, restart-safe, 외부 Mock) 추가.
- **실 DB에서만 드러난 결함 4건(모킹 단위 테스트는 통과)**:
  1. Job `site_geog`(geography NOT NULL) 미기록 → `JobRepository.createWithGeog`(ST_SetSRID/ST_MakePoint).
  2. M5 Prisma 스키마 드리프트(가상 lat/lng vs 단일 geography 컬럼) → 스키마 + mobility/attendance repository(ST_X/ST_Y).
  3. `open→filled` 불법 Job 전이(matching 미설정) → `afterConfirm`에서 open→matching 승격.
  4. 탑승 JWS `exp`가 전역 JwtModule 기본값과 충돌 → `expiresIn` 서명 옵션으로 설정.
  - 변경: `apps/backend/src/modules/job|mobility|attendance/*.repository.ts`, `prisma/schema.prisma`, `application.service.ts`, `boarding-token.service.ts`.
- **검증**: build OK · unit 494 pass · lint error 0 · `test:int` 12 pass(×2, restart-safe). 기록: 당시 `docs/BUG_INTEGRATION_v1.md`(D18에서 `docs/VERIFICATION.md`로 통합).

## [2026-12-14] — 2026-06-21 · D13. 테스트 파일 lint warning 정리

- `[chore]` · 2026-06-21 · 상태: `완료` · 커밋 `afa5d1e`
- **내용**: `eslint.config.mjs`에서 `@typescript-eslint/no-explicit-any`를 `*.spec.ts`에만 완화(프로덕션 코드는 엄격 유지), 불필요한 eslint-disable 지시문 제거.
- **검증**: backend lint 0 problems(이전 68 warnings) · build + 494 tests green.

## [2026-12-14] — 2026-06-21 · D12. M9 예외·관측성 하드닝

- `[feat]` · 2026-06-21 · 상태: `완료` · 커밋 `09ee2b0`
- **내용**: 감사 이벤트 카탈로그, payload_hash, 자동화 실패 분류기, 재시도 엔진, 장애 알림, OTel 지표. 상세 작업 분해는 `IMPLEMENTATION.md` M9.
- **검증**: backend build 0 errors · jest 71 suites / 494 pass · lint 0 errors(68 warnings, spec `no-explicit-any`).

## [2026-12-14] — 2026-06-21 · D11. M8 기관 관제 대시보드

- `[feat]` · 2026-06-21 · 상태: `완료` · 커밋 `6d9d803`
- **내용**: MetricCalculator(지표·예산 계산), 대시보드 엔드포인트 5종, CSV/PDF 리포트, 대시보드 화면 6종. 외부(Object Storage 등)는 포트 뒤 Mock. 상세는 `IMPLEMENTATION.md` M8.
- **검증**: backend build OK · jest 61 suites / 450 pass · lint 0 errors; `apps/dashboard` build OK(11 routes) · lint 0.

## [2026-12-14] — 2026-06-21 · D10. M7 신뢰·위험 룰엔진

- `[feat]` · 2026-06-21 · 상태: `완료` · 커밋 `116f0eb`
- **내용**: 신뢰 점수, 위험 신호 auto_action, M4 Trust/Welfare 스텁을 실구현으로 교체. 상세는 `IMPLEMENTATION.md` M7.
- **검증**: backend build 0 errors · jest 52 suites / 400 pass · lint 0 errors(64 warnings).

## [2026-12-14] — 2026-06-21 · D9. M6 자동 지급·복지

- `[feat]` · 2026-06-21 · 상태: `완료` · 커밋 `3905d17`
- **내용**: 룰 기반 지급 계산, 멱등키, 지급 상태머신, 재시도, 복지 위험 안내. PG/은행은 Mock. 상세는 `IMPLEMENTATION.md` M6.
- **검증**: backend build OK · jest 44 suites / 344 pass · lint 0 errors(61 warnings); senior-web·employer-web build OK · lint 0.

## [2026-12-14] — 2026-06-21 · D8. M5 통근·출근 자동확인

- `[feat]` · 2026-06-21 · 상태: `완료` · 커밋 `6b249ad`
- **내용**: JWS 탑승 토큰, 지오펜스, 출근 검증 점수, WorkCompletionProof. 상세는 `IMPLEMENTATION.md` M5.
- **검증**: backend build 0 errors · jest 37 suites / 300 pass · lint 0 errors(31 warnings).

## [2026-12-14] — 2026-06-21 · D7. M4 자동 매칭 (관통 1차)

- `[feat]` · 2026-06-21 · 상태: `완료` · 커밋 `f1db54b`
- **내용**: 하드 필터, 6종 점수 모델, apply/confirm, 정원 충족→filled. 상세는 `IMPLEMENTATION.md` M4.
- **검증**: backend build 0 errors · jest 30 suites / 236 pass · lint 0 errors; senior-web(6 routes)·employer-web build OK · lint clean.

## [2026-12-14] — 2026-06-21 · D6. M3 AI 음성 접수

- `[feat]` · 2026-06-21 · 상태: `완료` · 커밋 `07ad6a1`
- **내용**: VoiceIntent, RuleBasedNLU, 슬롯 추출, 신뢰도 기반 재확인, STT/TTS 포트. 상세는 `IMPLEMENTATION.md` M3.
- **검증**: backend build exit 0 · jest 19 suites / 148 pass · lint 0 errors; senior-web build OK · lint clean.

## [2026-12-14] — 2026-06-21 · D5. 중첩 `.omc` 상태 디렉터리 gitignore

- `[chore]` · 2026-06-21 · 상태: `완료` · 커밋 `93487c4`
- **내용**: 하위 경로의 `.omc` 상태 디렉터리를 버전관리에서 제외.
- **검증**: 비대상(설정 파일만 변경).

## [2026-12-14] — 2026-06-21 · D4. M2 공고 등록

- `[feat]` · 2026-06-21 · 상태: `완료` · 커밋 `2124a21`
- **내용**: Job 스키마(geography), CRUD + close, 상태머신, 역할별 가시성, 반복 등록(recurrence). 상세는 `IMPLEMENTATION.md` M2.
- **검증**: backend build 0 errors · jest 14 suites / 105 pass · lint 0; employer-web build OK · lint clean.

## [2026-12-14] — 2026-06-21 · D3. M1 인증·프로필·역할

- `[feat]` · 2026-06-21 · 상태: `완료` · 커밋 `840d07f`
- **내용**: OTP(Mock)→JWT, RBAC 4역할, 프로필, 지급 계좌 토큰화, AuditEvent. 상세는 `IMPLEMENTATION.md` M1.
- **검증**: backend build 0 errors · jest 10 suites / 62 pass · lint 0; senior-web·employer-web build OK · lint clean.

## [2026-12-14] — 2026-06-21 · D2. M0 프로젝트 기반

- `[feat]` · 2026-06-21 · 상태: `완료` · 커밋 `86391e3`
- **내용**: npm workspaces 모노레포, NestJS 12개 도메인 모듈 골격, Prisma User + PostGIS, JWT/RBAC/throttler/로깅, OTel, `/v3/health`, 웹앱 3종 골격, docker-compose, GitHub Actions CI. 상세는 `IMPLEMENTATION.md` M0.
- **검증**: backend build exit 0 · jest 3 suites / 12 pass · lint 0; dashboard·senior-web·employer-web build OK · lint clean.

## [2026-12-14] — 2026-06-21 · D1. 저장소 초기화 + 웹앱(PWA) 빌드 컨텍스트

- `[chore]` · 2026-06-21 · 상태: `완료` · 커밋 `37687d1`
- **내용**: git 저장소·`.gitignore` 초기화, 스펙 문서(PRD·TRD·IMPLEMENTATION·ROADMAP·PLAN) 반입, `docs/BUILD_CONTEXT.md` 작성.
- **결정**: 클라이언트를 네이티브 Android → **Next.js PWA**로 전환(비즈니스 로직이 서버사이드라 영향 없음), 외부 의존성 전부 Mock, 검증 기준 build+test+lint. 상세 `docs/BUILD_CONTEXT.md`.
- **검증**: 비대상(문서·설정만).
