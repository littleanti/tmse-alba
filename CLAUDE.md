# 틈새알바 (tmse-alba) — 프로젝트 작업 규칙 (CLAUDE.md)

지방 시니어 일자리 자동화 운영 인프라. **spec-first 프로젝트** — `docs/PRD`·`TRD`·`IMPLEMENTATION`·`ROADMAP`·`PLAN`이 진실원천이고,
구현은 그 문서에서 도출된다. 따라서 문서와 코드의 일치를 규율로 강제한다.

---

## Ground Rules (필수)

### GR-1. 문서 먼저 → 구현 → 검증 → 문서 재갱신 → 커밋/푸시 (Docs-driven loop)
**소스 코드가 바뀌는 모든 작업**(feat / fix / 동작 변경 / 리팩터링)은 아래 5단계를 순서대로 따른다.

1. **① 문서 업데이트 (코드 전)** — 무엇을·왜 바꾸는지 먼저 글로 적는다.
   - 변경 이력: `docs/IMPLEMENTATION_NOTES.md` 맨 위에 항목 추가(태그 + 변경 예정 파일 경로 + 의도).
   - 계약/스펙/동작이 바뀌면 관련 상위 문서(`PRD` / `TRD` / `IMPLEMENTATION` / `ROADMAP` / `PLAN`)의
     해당 서술도 갱신하고, 옛 서술이 새 동작과 모순되면 **정정**한다.
   - **IMPLEMENTATION ↔ PLAN drift 방지**: `IMPLEMENTATION`의 마일스톤 작업 분해(M0~M9)가 바뀌면, 그 내용을
     실행 체크리스트로 근접 패러프레이즈한 `PLAN §5`의 개발 TODO(🔨)를 **같은 커밋에서** 재동기화한다.
     (두 문서는 의도적으로 분리되어 있고 `PLAN §1.2`가 인정한 denormalization이므로, 이 한 표면만 수동 동기화가 필요하다.)
   - **버그 조사 예외**: 원인 파악을 위해 코드를 먼저 읽는 것은 허용한다. 단, **코드에 손대기 전에**
     "증상 / 원인 / 수정안"을 `docs/BUG_*.md`(또는 NOTES 항목)에 먼저 적고 시작한다.
2. **② 구현** — ①에 적은 범위대로 코드를 수정한다. 명세(`IMPLEMENTATION`)와 `docs/BUILD_CONTEXT.md` 규약을 지킨다.
3. **③ 검증 (GR-2)** — build + test + lint가 green인지 확인한다. 실패하면 ②로 돌아간다.
4. **④ 문서 재갱신 (검증 후)** — `IMPLEMENTATION_NOTES.md` 항목을 **실제 결과 + 검증 증거**로 마무리한다
   (예: "build OK / unit 494 pass / lint 0 / test:int 12 pass"). ①에서 적은 의도와 실제가 다르면 정정한다.
5. **⑤ 커밋 · 푸시** — Conventional Commit으로 커밋(GR-4). 원격이 설정돼 있으면 푸시한다.

> 동작이 전혀 바뀌지 않는 사소한 변경(오타·포매팅·주석)은 GR-1에서 제외한다.
> "완료"는 ③ 검증 증거 없이는 선언하지 않는다.

### GR-2. 검증 기준 (Definition of Done)
- **백엔드(`apps/backend`)**: `npm run build`(nest build) 에러 0 · `npm test`(Jest 단위) 전부 통과 · `npm run lint`(ESLint) **error 0**(warning 허용).
  도메인 룰/상태머신/계산식 변경 시 해당 단위 테스트를 함께 추가/갱신한다.
- **웹앱(`apps/dashboard` / `apps/senior-web` / `apps/employer-web`)**: 최소 `npm run build` + `npm run lint` green. 로직이 있으면 단위 테스트 추가.
- **실 DB가 떠 있을 때(선택, 더 강한 검증)**: `apps/backend`에서 `npm run test:int`(실 PostGIS+Redis, 외부는 Mock). PostGIS/멱등/상태머신처럼 단위로 못 잡는 것을 검증.
- **브라우저 동작 검증(선택)**: Chrome MCP로 실 서버 E2E. 결과는 `docs/VERIFICATION.md`.
- DB/외부 인프라 기동·포트 등 환경 절차는 메모리/`docs/BUILD_CONTEXT.md` 참조(예: 이 머신은 Redis를 16379로 매핑).

### GR-3. 환경·아키텍처 제약 (`docs/BUILD_CONTEXT.md`가 단일 진실원천)
- 클라이언트는 **Next.js 모바일 웹앱(PWA)** 으로 구현한다(네이티브 Android 아님). 비즈니스 로직은 전부 서버사이드.
- 외부 의존성(OTP·STT/TTS·지도·PG/은행·NFC/BLE)은 **Port 뒤 Mock/Stub**. 실연동은 해당 게이트 통과 후에만.
- 모노레포(npm workspaces): `apps/backend`(NestJS 모듈러 모놀리식) + 3개 Next.js 앱. 선행 마일스톤 산출물을 재사용하고 중복 생성하지 않는다.

### GR-4. 커밋 규약
- Conventional Commits + 마일스톤 스코프: `feat(M4): …`, `fix(M1): …`, `test(integration): …`, `docs: …`, `chore: …`.
- 본문에 **무엇을 검증했는지**(build/test/lint, 필요시 int/e2e) 명시.
- 기본 브랜치에서 위험한 작업을 할 때는 브랜치를 먼저 판다. 커밋는 자동으로 수행하고, 푸시는 사용자가 요청할 때 수행한다.
- 커밋 메시지 끝에: `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`

---

## 문서 지도 (`docs/`)
| 문서 | 역할 |
|---|---|
| `PRD.md` | 무엇을/왜 (제품 요구·KPI) |
| `TRD.md` | 어떻게 (기술 설계·스키마·API 계약) |
| `IMPLEMENTATION.md` | 무엇을 만드나 (M0~M9 상세 작업·코드·DDL) — **구현 단일 진실원천** |
| `ROADMAP.md` | 언제/왜 단계가 열리나 (Phase 게이트) |
| `PLAN.md` | 일정·검증 골(🎯)·개발 TODO(🔨) |
| `BUILD_CONTEXT.md` | 이 환경 실행 규약 (웹앱 전환·Mock·검증 바) |
| `IMPLEMENTATION_NOTES.md` | **변경 이력(Changelog)** — GR-1의 기본 문서 |
| `VERIFICATION.md` | 통합 검증 보고 — 브라우저 E2E + 실 DB 통합테스트 결함·수정·회귀 |
| `WIREFRAME.md` | 화면 설계 — 대시보드·시니어·구인자 전 페이지 레이아웃(와이어프레임) |

## 참고/규약
- **사용자 노출 문자열**: 현재 i18n 시스템은 **미도입** 상태(한국어 문자열). 도입 전까지는 문자열 일관성과 접근성(큰 글씨/고대비/ARIA/큰 터치영역, 시니어 앱 우선)을 유지한다. i18n 도입은 별도 결정 후 일괄 적용한다(부분 도입 금지).
- 임시 파일은 저장소가 아니라 스크래치 디렉터리에 둔다.
