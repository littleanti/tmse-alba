# BUILD CONTEXT (구현 에이전트 필독)

이 파일은 `docs/IMPLEMENTATION.md`(구현 명세)와 `docs/PLAN.md`(마일스톤 계획)를
**이 개발 환경의 제약에 맞게 조정**한 실행 규약이다. 구현/검증 에이전트는 작업 전 반드시 읽는다.
작업 절차·검증 기준·커밋 규약은 루트 `CLAUDE.md`(GR-1~GR-5)가 정한다 — 이 파일은 환경·아키텍처 조정만 다룬다.

## 1. 환경 제약 (확정)
- **Docker Desktop 있음(PATH 미등록)** → PostgreSQL+PostGIS·Redis를 `infra/docker-compose.yml`로 띄워 실 DB 통합 테스트 가능(§5).
  초기(2026-06-21)에는 Docker 없이 시작했고, 2026-06-23부터 실 DB 검증을 쓴다(`docs/LOG.md` D14).
- **Android SDK/Gradle 없음** → 네이티브 Kotlin 앱 빌드 불가.
- 사용 가능: Node 24, npm, Java 17, git, Docker Desktop. OS: Windows (Git Bash + PowerShell).

## 2. 핵심 결정 — 클라이언트는 모바일 웹앱(PWA)
- IMPL이 "Kotlin + Jetpack Compose"로 명시한 **시니어 앱 / 구인자 앱**은
  **Next.js 모바일 웹앱(PWA)** 으로 구현한다. (네이티브 아님)
- 근거: 모든 비즈니스 로직은 서버사이드다. STT/TTS/NLU는 Port로 텍스트만 수신,
  QR은 서버 발급 JWS 토큰, 지오펜스·거리는 서버 계산(매칭 후보 `ST_DWithin`, 출근·도착 판정은 haversine), 출근 방식은 `qr|nfc|gps|employer_confirm`로 추상화.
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
├─ packages/        # 공유 타입/유틸 (선택 — 현재 없음)
├─ infra/           # docker-compose (PostGIS·Redis)
└─ docs/
```
- npm workspaces 사용(pnpm 미설치). Turborepo는 쓰지 않는다(루트 npm scripts로 충분).

## 4. 외부 의존성은 전부 Mock (Port 뒤)
- OTP(인증), STT/TTS/NLU, 지도(좌표 직접입력 Stub), PG/은행 지급, NFC/BLE 모두 **Mock/Stub 구현**.
  실연동 금지. IMPL §5 / 각 마일스톤 "외부 의존성 전략" 절을 따른다.

## 5. DB 전략 — 단위(모킹) + 실 DB 통합
- 도메인 로직 단위 테스트(`npm test`)는 Repository/Prisma를 **모킹**하여 작성한다(순수 함수·서비스 로직 중심).
  좌표/거리 계산이 서비스에 박혀 있으면 순수 함수로 분리해 테스트 가능하게 한다.
- **모킹 단위 테스트는 DB 수준 결함을 놓친다** — 2026-06-23 실 DB 통합에서 단위 테스트 전부 통과 상태의 결함 4건이 드러났다(`docs/LOG.md` D14).
  PostGIS·멱등 UNIQUE·상태머신처럼 DB에 기대는 변경은 실 DB 통합 테스트로 확인한다.
- 실 DB 기동(이 머신):
  - Docker가 PATH에 없다 → PowerShell에서 `$env:PATH = 'C:\Program Files\Docker\Docker\resources\bin;' + $env:PATH` 후 사용.
  - Redis는 **16379**로 매핑한다(호스트 6379·6380이 Windows 예약 범위) — gitignore된 `infra/docker-compose.override.yml` + `apps/backend/.env`의 `REDIS_URL=redis://localhost:16379`.
  - `docker compose -f infra/docker-compose.yml up -d` → `cd apps/backend && npx prisma generate && npx prisma migrate deploy`.
  - `npm run test:int`(`test/jest-int.json`, `*.int-spec.ts`, runInBand, 외부는 Mock). 대시보드 dev 데이터는 `npm run seed:dev`.

## 6. 검증 통과 기준
- `CLAUDE.md` **GR-3**(통과 기준)과 GR-1 "검증 정책"(실행 시점)을 따른다. 여기에 따로 적지 않는다.

## 7. 버그 처리
- 원인 조사는 코드를 먼저 읽어도 되지만, **코드에 손대기 전에** "증상 / 원인 / 수정안"을 `docs/LOG.md` 착수 항목
  (분량이 크면 별도 `docs/BUG_*.md`)에 적는다 — `CLAUDE.md` GR-1 ① 버그 조사 예외.
- 통합 검증(실 DB·브라우저 E2E)에서 찾은 결함·수정·회귀는 `docs/VERIFICATION.md`에 남긴다.
- 커밋 메시지는 `CLAUDE.md` GR-5.

## 8. 작업 원칙
- IMPL 해당 마일스톤 절을 **단일 진실원천**으로 삼되, 위 환경 조정(웹앱/Mock/검증바)을 우선 적용한다.
- 선행 마일스톤 산출물(이미 만든 모듈/스키마/Port)을 재사용한다. 중복 생성 금지.
- 큰 설치(npm install)는 node_modules가 이미 있으면 생략한다.
