# 00 — BUILD CONTEXT (구현 에이전트 필독)

이 파일은 `docs/03_IMPLEMENTATION_v1.md`(구현 명세)와 `docs/05_PLAN_v3.md`(마일스톤 계획)를
**이 개발 환경의 제약에 맞게 조정**한 실행 규약이다. 구현/검증 에이전트는 작업 전 반드시 읽는다.

## 1. 환경 제약 (확정)
- **Docker 없음** → PostgreSQL+PostGIS·Redis를 띄울 수 없다. 실 DB 통합 테스트 불가.
- **Android SDK/Gradle 없음** → 네이티브 Kotlin 앱 빌드 불가.
- 사용 가능: Node 24, npm 8, Java 17, git. OS: Windows (Git Bash + PowerShell).

## 2. 핵심 결정 — 클라이언트는 모바일 웹앱(PWA)
- 03_IMPL이 "Kotlin + Jetpack Compose"로 명시한 **시니어 앱 / 구인자 앱**은
  **Next.js 모바일 웹앱(PWA)** 으로 구현한다. (네이티브 아님)
- 근거: 모든 비즈니스 로직은 서버사이드다. STT/TTS/NLU는 Port로 텍스트만 수신,
  QR은 서버 발급 JWS 토큰, 지오펜스는 서버 `ST_DWithin`, 출근 방식은 `qr|nfc|gps|employer_confirm`로 추상화.
  따라서 네이티브→웹 전환은 **비즈니스 로직에 영향이 없다.**
- 디바이스 기능 매핑(클라이언트 한정): 온디바이스 STT→Web Speech API(`webkitSpeechRecognition`),
  TTS→`speechSynthesis`, 햅틱→`navigator.vibrate`, QR→JS QR lib + `getUserMedia`, GPS→Geolocation API.
- 접근성 요구(큰 글씨/고대비/TalkBack/큰 터치영역)는 웹 a11y(ARIA, `rem`, 대비, 키보드/스크린리더)로 충족.

## 3. 모노레포 구조 (확정)
```
tmse-alba/
├─ apps/
│  ├─ backend/      # NestJS 모듈러 모놀리식 (TS) — 핵심, 가장 엄격히 검증
│  ├─ dashboard/    # Next.js 기관 관제 대시보드 (M8)
│  ├─ senior-web/   # Next.js PWA — 시니어 앱 대체
│  └─ employer-web/ # Next.js PWA — 구인자 앱 대체
├─ packages/        # 공유 타입/유틸 (선택)
└─ docs/
```
- npm workspaces 사용(pnpm 미설치). Turborepo는 선택(없으면 npm scripts로 충분).

## 4. 외부 의존성은 전부 Mock (Port 뒤)
- OTP(인증), STT/TTS/NLU, 지도(좌표 직접입력 Stub), PG/은행 지급, NFC/BLE 모두 **Mock/Stub 구현**.
  실연동 금지. 03_IMPL §5 / 각 마일스톤 "외부 의존성 전략" 절을 따른다.

## 5. DB 전략 (Docker 없음 대응)
- Prisma 스키마/마이그레이션 파일은 명세대로 **작성**한다(실행은 불가할 수 있음).
- 도메인 로직 단위 테스트는 Repository/Prisma를 **모킹**하여 작성한다(순수 함수·서비스 로직 중심).
- PostGIS가 필요 없는 일부 로직은 `pg-mem`으로 통합 테스트 가능(선택). PostGIS 의존 로직은 단위 테스트로 대체.
- 좌표/거리 계산이 서비스에 박혀 있으면 순수 함수로 분리해 테스트 가능하게 한다.

## 6. 마일스톤별 검증 통과 기준 (DoD, 이 환경 한정)
각 마일스톤은 아래가 모두 green이어야 "검증 통과"다:
1. `npm run build`(또는 `tsc --noEmit`)가 **에러 0**.
2. `npm test`(Jest 단위 테스트)가 **전부 통과**. 해당 마일스톤 도메인 룰/상태머신/계산식에 테스트가 존재.
3. `npm run lint`(ESLint)가 **에러 0** (warning은 허용 가능, error는 불가).
- 웹앱(senior-web/employer-web/dashboard)은 최소 `build`+`lint` green. 로직이 있으면 단위 테스트 추가.

## 7. 버그 루프 규약
- 검증 실패 시: 실패 내용을 `BUG_{마일스톤}_v{라운드}.md`(예: `BUG_M4_v1.md`)에 정리 → 코드 수정 → 재검증.
  green 될 때까지 반복(라운드 상한 내). green 후 커밋.
- 커밋 메시지: `feat(M{n}): <요약>` 또는 `fix(M{n}): <요약>`. 본문에 무엇을 검증했는지 명시.

## 8. 작업 원칙
- 03_IMPL 해당 마일스톤 절을 **단일 진실원천**으로 삼되, 위 환경 조정(웹앱/Mock/검증바)을 우선 적용한다.
- 선행 마일스톤 산출물(이미 만든 모듈/스키마/Port)을 재사용한다. 중복 생성 금지.
- 큰 설치(npm install)는 node_modules가 이미 있으면 생략한다.
