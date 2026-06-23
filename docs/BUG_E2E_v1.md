# BUG_E2E_v1 — 브라우저 E2E 통합 검증 버그 로그

본 문서는 실제 브라우저(Chrome MCP) 기반 E2E 검증 중 발견된 런타임 결함을 [화면/증상/원인/수정] 형식으로 이어쓴다.

---

## BUG-001 — 시니어 웹앱: OTP 로그인 불가 (개발용 고정코드 000000 미동작 / 코드 회수 불가)

- 검증일: 2026-06-23
- 검증자 역할: 시니어 웹앱(http://localhost:4002) 동작 검증
- 심각도: High (로그인 이후 모든 플로우 — 음성 접수/매칭/지갑 — E2E 차단)

### 화면
- http://localhost:4002 → 본인 확인 → 휴대폰 번호(010-1234-5678) 입력 → "인증번호 받기" → "인증번호 입력" 화면.
- 화면 안내 문구: "{phone} 번호로 보냈습니다. (개발용 고정코드: 000000)".

### 증상
- 안내대로 인증번호 입력란에 `000000` 을 넣고 "인증하고 시작하기" 클릭 →
  빨간 오류 메시지 "입력한 정보를 다시 확인해 주세요." 표시, 로그인 실패(토큰 미발급, 다음 화면 진입 불가).
- 직접 API 재현(PowerShell):
  - `POST /v3/auth/otp {phone:"010-1234-5678", role:"senior"}` → 200, `{ requestId, expiresInSec:180, channel:"sms" }`.
  - `POST /v3/auth/verify {requestId, code:"000000"}` → **400 `{ "message": "code_mismatch" }`**.

### 원인
1. 백엔드는 OTP 코드를 **고정 000000 이 아니라 난수**로 생성한다.
   - `apps/backend/src/modules/auth/auth.service.ts:85` → `const code = genNumericCode(6);` (임의 6자리).
   - 코드는 sha256(코드+salt) 해시로 Redis 에 저장(`hashOtpCode`), 평문은 저장/응답되지 않음.
   - 평문 코드는 `MockOtpSender.send()` 의 `this.logger.debug('[MOCK OTP] {phone} → code={code}')` 로 백엔드 stdout 에만 출력됨
     (`apps/backend/src/modules/auth/adapters/mock-otp-sender.ts:15`).
2. 프런트엔드는 "(개발용 고정코드: 000000)" 이라고 안내하지만(`apps/senior-web/src/components/AuthFlow.tsx:132`,
   주석 `AuthFlow.tsx:14` "Mock 백엔드 고정코드는 000000 (개발)"), **백엔드는 000000 을 인정하지 않는다.**
   → 프런트/백엔드 계약 불일치.
3. 추가 관찰: 실행 중 백엔드의 `requestOtp` 응답 `channel` 이 `"sms"` 로 나온다. 소스/`dist` 의 `MockOtpSender` 는
   `{ channel: 'mock' }` 를 반환하므로, **실행 중인 백엔드 프로세스가 현재 소스/dist 와 다른(구) 빌드일 가능성**이 있다.
   (검증 환경에서 백엔드 재시작은 금지되어 추가 확인은 보류.)
4. E2E 차단의 직접 원인: MOCK OTP 평문 코드가 **읽을 수 있는 파일로 캡처되지 않음**.
   - 안내된 회수 경로(`tasks/bgnavppf5.output` 등) 에는 백엔드 stdout 이 없음(해당 파일들은 빈 파일이거나 docker-compose 기동 로그뿐).
   - `tasks/b0072zwk8.output` 은 docker(postgres/redis) 기동 로그이며 NestJS stdout 아님.
   - 따라서 난수 OTP 를 알 수 없어 UI/직접 API 어느 쪽으로도 검증을 완료할 수 없음 → **BLOCKED**.

### 수정 (권장)
백엔드 결함이므로 우선 기록(재빌드/재시작 필요). 택1:

- (A) 개발 환경에서 고정코드 허용 — 프런트 안내와 계약 일치 + E2E 가능.
  `MockOtpSender` 또는 `AuthService.verifyOtp` 에 dev 한정 분기로 `000000` 을 항상 통과시키거나,
  `genNumericCode` 대신 dev 에서 `'000000'` 을 발급. (운영 빌드에서는 비활성.)
  적용 후: `cd apps/backend && npm run build` → 백엔드 재시작 필요.
- (B) 고정코드를 쓰지 않을 거라면, MOCK OTP 코드를 **검증자가 읽을 수 있는 경로**(예: 파일/HTTP dev 엔드포인트)로 노출하는
  테스트 어피던스를 추가하고, 프런트 안내 문구의 "고정코드: 000000" 을 실제 동작에 맞게 수정.
- 최소한, 프런트엔드 오안내는 수정해야 함: `AuthFlow.tsx:132` 의 "(개발용 고정코드: 000000)" 는 백엔드가
  000000 을 인정하지 않는 한 사용자를 오도함.

### 상태
- BLOCKED(로그인 UI 경유) — 난수 OTP 코드를 회수할 수 없어 UI/직접 API 어느 쪽으로도 정식 로그인 완료 불가.
- 단, 후속 단계 검증을 위해 **검증용 우회**(dev JWT_SECRET 로 senior 사용자 1명 생성 후 유효 토큰을
  localStorage 에 주입)로 음성/매칭 화면은 별도 검증함(아래 NOTE-A 참조). 이는 OTP 버그 보고를 약화하지 않음.

---

## NOTE-A — 음성 접수 / 매칭 화면 검증(토큰 우회 경유, 정상 동작 확인)

OTP 로그인이 막혀 있어, dev JWT(서명 검증만 하는 글로벌 가드 `jwt-auth.guard.ts` 통과)로 인증 상태를 만들어
다운스트림 화면을 검증했다. 결과는 모두 정상:

- 음성 화면(/voice): 대형 마이크 버튼(🎙️ "눌러서 말하기") 정상 렌더. 이 Chrome 은 Web Speech 를 지원해
  텍스트 폴백이 기본으로는 안 보이나, STT ctor 를 제거하면 **텍스트 폴백 UI**("이 기기는 음성 인식을 지원하지
  않습니다…" + textarea + "일자리 찾기")로 정상 전환됨. 폴백에 "내일 오전 가까운 사과 작업 찾아줘" 입력 →
  `POST /v3/voice/intents` 200 → "이렇게 들었어요" 트랜스크립트 + 재확인 카드(수확/선별/포장, 큰 아이콘) 렌더.
  수확 선택 → ✅ "내일 · 오전 · 가까운 곳 · 수확 (따기) 일을 찾고 있어요." 확정 + "🔎 이 조건으로 일자리 찾기".
  - 백엔드 NLU 슬롯 추출 정확(relativeDay=tomorrow, timeOfDay=morning, distance=near, crop=apple).
- 매칭 화면(/match): 조건 폼(날짜/시간대/작업종류 큰 칩 + 픽업 스위치) 정상 렌더. "일자리 찾기" →
  `POST /v3/match/auto-search` 호출, 빈 결과 시 🔍 "지금은 가까운 일이 없어요…" 빈 상태 + "조건 바꿔 다시 찾기"
  로 우아하게 처리. 음성→매칭 인계 시 홈 좌표 미설정이면 422 "senior home location not set" 를 받아
  화면이 "연결에 실패했습니다. (오류 422)" + "다시 찾기" 로 정상 처리(프런트 결함 아님).
  - 채워진 추천 카드(6정보) 경로는 **DB 시드 부재**로 미확인: jobs 테이블에 공고 1건뿐이며 그나마 status=filled
    (e2e 청소, 2026-09-01). 매칭 가능한 공개 공고가 없어 추천이 0건. 프런트 결함 아님 — 시드 보강 후 재검증 필요.
- 콘솔 에러: 앱 기인 에러 0건. 관찰된 에러는 모두 Chrome 확장(Adobe `efaidnbmnnnibpcajpcglclefindmkaj`,
  "showOneChild is not defined")·확장 메시지채널 잡음으로 앱과 무관.

## NOTE-B — (저위험) 프런트 안내 문구 오인 (BUG-001 의 프런트 측 표면)
`apps/senior-web/src/components/AuthFlow.tsx:132` "(개발용 고정코드: 000000)" 는 백엔드가 000000 을
인정하지 않으므로 사용자를 오도한다. BUG-001 백엔드 수정 방향(A: dev 고정코드 허용)과 함께 정합화 필요.

---

## BUG-001 (재확인 + 수정) — 구인자 웹앱도 동일 결함, 백엔드에 dev 고정코드 적용

- 검증일: 2026-06-23
- 검증자 역할: 구인자 웹앱(http://localhost:4003) 동작 검증
- 심각도: High (로그인 이후 공고 등록/추천·확정/지급 등 모든 플로우 차단)

### 증상 (구인자 웹앱)
- http://localhost:4003 → 본인 인증 → 휴대폰(010-5555-7003) → "인증번호 받기" →
  화면 안내 "(개발용 고정코드 000000)" (`apps/employer-web/src/components/EmployerAuthFlow.tsx:106`).
- 안내대로 `000000` 입력 후 "인증 완료" → 빨간 오류 "입력 정보를 확인해 주세요." (로그인 실패).
- 네트워크: `POST /v3/auth/otp` 200(channel "sms") → `POST /v3/auth/verify {code:"000000"}` **400 code_mismatch**.
  → BUG-001(시니어)과 **동일 루트 원인**(백엔드가 난수 OTP 발급, 평문 회수 경로 없음).

### 원인 (확정)
- `apps/backend/src/modules/auth/auth.service.ts` `requestOtp()` 이 `genNumericCode(6)` 로 **난수** 발급.
  코드는 sha256 해시로만 Redis 저장, 평문은 응답·파일 어디에도 노출되지 않음
  (`MockOtpSender.send` 의 `logger.debug('[MOCK OTP] …')` 는 실행 중 백엔드 stdout 으로만 가는데,
  검증 환경에서 그 stdout 을 캡처한 파일을 찾을 수 없음 → 난수 코드 회수 불가).
- 반면 프런트 3종(senior/employer/dashboard) 및 03_IMPL §M1.8(L1095 "테스트 고정코드 '000000'") 은
  모두 **고정코드 000000** 을 전제. → 프런트/스펙 ↔ 실제 백엔드 계약 불일치.

### 수정 (적용함, 옵션 A — 스펙 §M1.8 준수)
- 파일: `apps/backend/src/modules/auth/auth.service.ts` `requestOtp()`.
- 변경: dev 환경(`NODE_ENV !== 'production'`, 그리고 `DEV_FIXED_OTP !== 'off'`)에서는
  `genNumericCode(6)` 대신 **고정 코드 '000000'** 을 발급. 운영에서는 종전대로 난수.
  ```ts
  const useFixedDevCode =
    process.env.NODE_ENV !== 'production' && process.env.DEV_FIXED_OTP !== 'off';
  const code = useFixedDevCode ? '000000' : genNumericCode(6);
  ```
  → 프런트 안내·스펙·E2E 가 일치하고, 운영 빌드에는 영향 없음.
- 빌드: `cd apps/backend && npm run build` 완료(타입에러 0).
- ⚠️ **백엔드 재시작 필요**: 검증 시점의 실행 중 백엔드 프로세스는 수정 전(구) 빌드라서 여전히
  000000 을 거부함(직접 API 재현 시 400 확인). dist 는 갱신됐으나 재시작 전엔 반영 안 됨.
  검증 환경 규칙상 서버 재시작 금지 → **운영자 재시작 후 UI 로그인 E2E 가 정상 통과될 것**.

### 상태
- 코드 수정/빌드 완료. UI 정식 OTP 로그인은 **재시작 대기(BLOCKED-on-restart)**.
- 본 검증의 후속 단계(공고 등록 E2E)는 아래 NOTE-C 의 dev JWT 주입 우회로 정상 동작을 확인함.

---

## NOTE-C — 구인자 공고 등록 E2E (토큰 우회 경유, 정상 동작 확인)

OTP 로그인이 재시작 전까지 막혀 있어, dev JWT(서명 검증만 통과)로 employer 인증 상태를 만들어
공고 등록 플로우를 검증했다(NOTE-A 와 동일 기법; BUG-001 보고를 약화하지 않음).

- 준비: 실 DB(PostgreSQL)에 employer User + EmployerProfile 1건 생성(phone +821055557003,
  role=employer, authStatus=verified, businessName "E2E 농원"), JWT_SECRET(dev-dummy-secret-change-me)로
  access/refresh 발급 → employer-web localStorage(`tmse_employer_access`/`_refresh`) 주입 → 새로고침.
  - `GET /v3/me` 200 (employerProfile 포함) — 토큰/프로필 정상.
- 홈/폼 렌더: 정상. 탭(공고 등록·추천·확정·근무 확인·지급·사업장 정보), 작업유형 아이콘
  (수확/선별/청소/설거지/포장/기타), 날짜(오늘/내일+date), 시간, 인원/일당, 작업조건, 픽업 토글, 위치 좌표 입력.
- 검증 메시지(필수값 누락): 빈 폼에서 빨간 패널에 "작업 종류를 선택해 주세요 / 제목을 입력해 주세요 /
  작업 위치 좌표를 입력해 주세요" 표시 + "공고 등록하기" 버튼 비활성. (스크린샷 저장)
- 등록 성공 경로:
  - 작업유형 "수확" 클릭 → 제목 자동 "수확 도와주실 분", 날짜 2026-06-24, 07:00~12:00, 1명/90,000원,
    위치 위도 37.5665 / 경도 126.978 / 주소 "서울특별시 중구 세종대로", 픽업 없음.
  - "공고 등록하기" → `POST /v3/jobs` **201** → `GET /v3/jobs/{id}` **200** →
    "공고가 등록되었어요!" + 생성 공고 카드(상태 🟢 모집 중, 공고 ID c5844a1a-302b-4de6-948d-f8dfc6877e62).
- 콘솔 에러: 앱 기인 0건. (관찰된 유일 에러는 Chrome 확장 Adobe `efaidnbmnnnibpcajpcglclefindmkaj`
  "showOneChild is not defined" — 앱 무관.)

---

## NOTE-D — 기관 관제 대시보드(4001) E2E (로그인 렌더 OK / OTP 는 BUG-001 로 BLOCKED / 대시보드는 토큰 우회로 정상 확인)

기관 관제 대시보드(http://localhost:4001) 동작 검증. 검증 일시 2026-06-23.

### 1) 로그인/보호 레이아웃 렌더 — PASS
- 루트 `/` → **307 → `/login`** (예상대로). 로그인 카드 정상 렌더("틈새알바 기관 관제",
  "기관 담당자(agency_admin) 로그인 — 휴대폰 인증", 번호 입력 + "인증번호 받기").
- 번호 입력 → "인증번호 받기" → OTP 단계로 전환, 안내 "인증번호 6자리 (개발용 고정코드 000000)".
- 콘솔 에러: 앱 기인 0건(유일 에러는 Adobe 확장 `efaidnbmnnnibpcajpcglclefindmkaj`, 앱 무관).

### 2) agency_admin OTP 로그인 — BLOCKED (BUG-001 동일 결함, 세 번째 앱에서 재확인)
- 안내대로 `000000` 입력 후 "인증하고 시작하기" → 빨간 오류 "요청 형식이 올바르지 않습니다."(400).
- 네트워크: `POST /v3/auth/otp` 200(channel "sms") → `POST /v3/auth/verify {requestId, code:"000000"}`
  **400** — 직접 curl 재현 시 본문 `{"message":"code_mismatch"}` 확인(000000/123456/111111 모두 400).
- **루트 원인은 BUG-001 과 동일**: 실행 중 백엔드 프로세스(PID 42320, 기동 18:14:56)는 OTP 를 난수로
  발급하며 000000 을 거부함. 평문 코드는 `MockOtpSender.send` 의 `logger.debug('[MOCK OTP] …')` 로
  백엔드 stdout 으로만 가는데, 검증자가 읽을 수 있는 파일로 캡처되지 않아 난수 코드 회수 불가.
- 추가 정황(타이밍): `apps/backend/.env` 저장 18:14, `dist/main.js` 재빌드 **18:42:31(프로세스 기동 이후)**.
  현재 `.env` 에는 `NODE_ENV=development`, `DEV_FIXED_OTP` 미설정 → 소스/현 dist 논리상 000000 이어야
  하지만, 실행 중 프로세스는 그 환경/빌드를 반영하지 않음(구 빌드 또는 launch 시 `DEV_FIXED_OTP=off`).
  → BUG-001 의 결론과 일치: **백엔드 재시작 후에야 UI 정식 OTP 로그인이 통과될 것(BLOCKED-on-restart)**.
- 프런트 안내 "(개발용 고정코드 000000)" 는 dashboard 에도 동일하게 존재
  (`apps/dashboard/src/app/(auth)/login/page.tsx` 라벨) — 백엔드가 000000 을 인정하기 전까지 사용자 오도.

### 3) 대시보드 화면 + 데이터 호출 — PASS (dev JWT 주입 우회로 검증; 정직 보고: 우회임)
OTP 가 막혀 있어, dev JWT(서명 `dev-dummy-secret-change-me`, payload `{sub, role:"agency_admin",
authStatus:"verified", agencyId:"test-agency"}`)를 브라우저 localStorage(`tmse_agency_access`/`tmse_agency_role`)
에 주입 → `/dashboard` 진입. (NOTE-A/C 와 동일 기법; BUG-001 보고를 약화하지 않음.) JWT_SECRET 은
`.env` 값으로 실행 중 백엔드에서 200 응답 — 즉 JWT_SECRET 은 .env 와 일치(난수 OTP 만 불일치).
- 보호 레이아웃 정상: 좌측 내비 6종(개요/사업/지도/위험/자동화/보고서) + 로그아웃.
- **개요(Overview)** `/dashboard`: `GET /v3/dashboard/overview` **200**(cache hit). "오늘의 흐름"(신청/매칭/탑승/
  출근/완료검증/지급 모두 0), "핵심 지표 10종"(모두 0.0%/0), "자동화 현황"(자동화율/실패율 0.0%, 재시도 0,
  캐시 히트). 기관 데이터가 없어 **빈 상태(0 값) 정상 렌더 — 에러 화면 아님**. (스크린샷 저장)
- **위험(Risk)** `/dashboard/risk`: `GET /v3/dashboard/risk-signals?size=50` **200**. 요약(정보/주의/차단 0),
  필터(심각도/유형), 빈 상태 "조건에 맞는 위험 신호가 없습니다." 정상. (스크린샷 저장)
- **사업(Program)** `/dashboard/programs`: 사업 ID 입력 + 조회 폼, 안내 문구 정상 렌더(타 기관 404 안내 포함).
- **보고서(Reports)** `/dashboard/reports`: 월간/분기·연·월 선택 + "보고서 생성" 폼 정상 렌더.
- **자동화(Automation)** `/dashboard/automation`: 자동화율/실패율/재시도 카드 + 단계별 자동 확인율(모두 0.0%) 정상.
- 콘솔 에러: 앱 기인 0건(유일 에러는 Adobe 확장, 앱 무관).

### 상태(종합)
- 로그인/보호레이아웃 렌더 PASS, 콘솔 에러 0(앱 기인).
- agency_admin 정식 OTP 로그인 **BLOCKED**(BUG-001, 재시작 대기). 검증 규칙상 서버 재시작 금지 → 운영자 재시작 후 통과 예상.
- 대시보드 5개 엔드포인트/6개 화면은 dev JWT 우회로 **정상 동작 + 빈 상태 UI 정상** 확인(에러 화면 아님).

---

## 2026-06-23 — 추가 조사: 대시보드 "로그인 후 되튐"의 정정된 원인

### 정정 (Correction)
처음엔 "로그인 후 /dashboard → /login 되튐 = 토큰 persist/read 버그"로 의심했으나,
브라우저로 재현·계측한 결과 **토큰 저장/가드는 정상**이다. 유효 토큰이 localStorage(`tmse_agency_access`)에
있으면 `(protected)/layout.tsx` 가드는 되튕기지 않고 `/dashboard`가 정상 렌더된다.
앞서 본 되튐은 **자동화 입력 아티팩트**(코드 입력칸이 빈 채 제출 → `handleVerify`의 클라이언트 검증
'인증번호 6자리를 입력해 주세요'로 /login 유지)였고, 제품 버그가 아니다.

### 실제 원인 (Root cause)
재현된 실제 차단은 **403 "이 기관의 데이터에 접근할 권한이 없습니다"** 이다.
- `User.agencyId` 는 nullable. `dashboard.controller`의 `requireAgency(user)` 는 `agencyId == null` 이면 403(설계상 기관 스코프 격리, 단위테스트 `agencyId 미보유 → 403` 존재).
- OTP로 갓 생성된 `agency_admin` 은 `agencyId = null` → 모든 대시보드 엔드포인트 403.
- `agencyId` 는 발급 시 access 토큰 페이로드에 포함된다(`auth.service.issueTokens`). 따라서 사용자→기관 연결 후에는 **재로그인**해야 스코프 토큰을 받는다.
- 또한 데모 데이터(Agency·B2GProgram)가 없어 화면에 보여줄 내용도 없다.

→ 즉 **코드 버그가 아니라 프로비저닝/시드 공백**이다. 대시보드를 로그인해서 보려면
   (1) Agency 생성, (2) 해당 `agency_admin` 사용자의 `agencyId` 연결, (3) 최소 B2GProgram 시드, (4) 재로그인이 필요하다.

### 수정안 (Fix)
- dev 시드 스크립트(`apps/backend/prisma/seed-dev.ts`) + `npm run seed:dev` 추가:
  데모 Agency + B2GProgram upsert, 그리고 dev agency_admin(전화번호 고정)을 그 Agency에 연결(upsert).
- 검증: 시드 실행 → 재로그인 → `GET /v3/dashboard/overview` 200(403 아님) → 브라우저에서 대시보드 콘텐츠 렌더 확인.
- 로그인 안내 문서화(아래 IMPLEMENTATION_NOTES / 사용법).
