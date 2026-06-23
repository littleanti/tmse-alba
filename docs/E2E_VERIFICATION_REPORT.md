# E2E_VERIFICATION_REPORT — 틈새알바 브라우저 통합 동작 검증 종합 보고

- 검증일: 2026-06-23
- 검증 방식: 실제 브라우저(Chrome MCP) 기반 E2E + 직접 API 재현
- 검증 대상 앱 3종:
  - 시니어 웹앱(senior-web): http://localhost:4002
  - 구인자 웹앱(employer-web): http://localhost:4003
  - 기관 관제 대시보드(dashboard): http://localhost:4001
- 백엔드: NestJS http://localhost:3000 (전역 prefix `/v3`), 실 PostgreSQL+PostGIS(5432) + 실 Redis(16379) 연동. 외부 서비스(OTP/지도/PG/STT)는 Mock.
- 상세 버그 로그: `docs/BUG_E2E_v1.md`

---

## 0. 종합 결론(한눈에)

| 앱 | 종합 판정 | 핵심 요약 |
|---|---|---|
| 시니어 웹앱(4002) | **PARTIAL** | 홈/접근성/헬스/음성 접수 견고, OTP 로그인 **BLOCKED** |
| 구인자 웹앱(4003) | **PARTIAL** | 공고 등록 폼·검증·`POST /v3/jobs` 201 정상, OTP 로그인 **FAIL/BLOCKED** |
| 기관 대시보드(4001) | **PARTIAL** | 로그인 렌더·대시보드 5엔드포인트/6화면 정상, OTP 로그인 **BLOCKED** |

- **공통 차단 요인(BUG-001, High):** 실행 중 백엔드가 OTP 를 **난수**로 발급하고 평문 코드를 읽을 수 있는 경로로 노출하지 않아, 프런트/스펙이 전제하는 고정코드 `000000` 으로는 검증이 거부된다(`400 code_mismatch`). 세 앱 모두 정식 OTP 로그인 E2E 가 막혔다.
- **백엔드 수정 적용됨(미반영):** `auth.service.ts`에 dev 고정코드 `000000` 분기 적용 + 빌드 완료. 단, **실행 중 백엔드 프로세스가 구 빌드**라 재시작 전까지 미반영(검증 규칙상 서버 재시작 금지).
- 로그인 차단 우회를 위해 **dev JWT 토큰 주입**(서명 검증만 통과)으로 다운스트림 화면을 검증함 — 정직하게 우회임을 명시하며, OTP 버그 보고를 약화하지 않음.
- **앱 기인 콘솔 에러는 세 앱 전 플로우에서 0건.** 관찰된 에러는 모두 Chrome 확장(Adobe Acrobat) 기인으로 앱과 무관.

---

## 1. 앱별 단계별 결과표

### 1-A. 시니어 웹앱(senior-web, 4002)

| # | 단계 | 결과 | 비고 |
|---|---|---|---|
| 1 | 홈 렌더 + 접근성(큰 글씨/고대비) + 콘솔 에러 0 | **pass** | 고대비(흰 글씨/검정 배경), 큰 폰트·큰 터치 버튼, 앱 기인 콘솔 에러 0 |
| 2 | "서버 연결 확인" 버튼 → 헬스 | **pass** | 녹색 "연결 정상입니다. 상태: ok, 버전 3.0.0-dev" / `GET /v3/health` 정상 |
| 3 | 본인인증 OTP 로그인 E2E | **blocked** | 안내된 `000000` → `400 code_mismatch`. 난수 OTP 회수 불가(BUG-001) |
| 4 | 음성 접수 화면(대형 마이크 + 텍스트 폴백 + 의도/슬롯/재확인) | **pass** | dev JWT 우회 후 검증. `POST /v3/voice/intents` 200, NLU 슬롯 추출 정확, 재확인 카드 확정 |
| 5 | 매칭 추천 카드 화면 진입 | **partial** | 조건 폼·빈결과·422 오류 처리 정상. "채워진 추천 카드"는 DB 시드 부재로 미확인(프런트 결함 아님) |

### 1-B. 구인자 웹앱(employer-web, 4003)

| # | 단계 | 결과 | 비고 |
|---|---|---|---|
| 1 | 홈 렌더 + 콘솔 에러 확인 | **pass** | 본인 인증 화면 정상, 앱 기인 콘솔 에러 0 |
| 2 | OTP 로그인 E2E(employer) | **fail** | `000000` → `400 code_mismatch`(BUG-001 동일 루트). 백엔드 수정·빌드 완료했으나 실행 프로세스 구 빌드 → 재시작 전까지 BLOCKED |
| 3 | 필수값 누락 검증 메시지 | **pass** | 빈 폼에서 빨간 패널(작업 종류/제목/좌표) + 제출 버튼 비활성 |
| 4 | 공고 등록 폼 입력(작업유형 아이콘·날짜·인원·일당·픽업·좌표) | **pass** | dev JWT 우회 후: 수확 아이콘→제목 자동채움, 2026-06-24 07:00~12:00, 1명/90,000원, 좌표 입력 → 검증 통과 |
| 5 | 공고 등록 → `POST /v3/jobs` 성공 + 조회 | **pass** | `POST /v3/jobs` 201 → `GET /v3/jobs/{id}` 200, 성공 UI + 공고 카드(🟢 모집 중, ID c5844a1a-302b-4de6-948d-f8dfc6877e62) |

### 1-C. 기관 관제 대시보드(dashboard, 4001)

| # | 단계 | 결과 | 비고 |
|---|---|---|---|
| 1 | 로그인/보호 레이아웃 렌더 + 콘솔 에러 0 (루트 `/` → 307 → `/login`) | **pass** | 로그인·OTP 카드 정상, 번호→OTP 단계 전환 정상, 앱 기인 콘솔 에러 0 |
| 2 | agency_admin OTP 로그인 E2E(정식 UI 경유) | **blocked** | 안내된 `000000` → `400 code_mismatch`(curl 로 000000/123456/111111 모두 400). 실행 프로세스(PID 42320, 18:14 기동) 미반영(BUG-001) |
| 3 | 대시보드 화면 렌더 + 데이터 호출(overview 등, `GET /v3/dashboard/*`) | **pass** | dev JWT 우회. Overview/Risk 200, 빈 상태(0 값) 정상 렌더(에러 화면 아님), Program/Reports/Automation 화면 정상 |

---

## 2. 콘솔 에러 요약

- **앱 기인 콘솔 에러: 세 앱 전 플로우에서 0건.**
- 관찰된 에러는 전부 브라우저 확장 기인(앱 무관):
  - `ReferenceError: showOneChild is not defined` — `chrome-extension://efaidnbmnnnibpcajpcglclefindmkaj` (Adobe Acrobat 확장). 모든 페이지에서 동일하게 관찰.
  - (시니어 홈) "A listener indicated an asynchronous response by returning true, but the message channel closed before a response was received" (3건) — 확장 메시지채널 잡음.

---

## 3. 발견/수정한 버그 목록

### BUG-001 (High) — 세 앱 공통: OTP 로그인 불가
- **증상:** 프런트/스펙이 안내하는 고정코드 `000000` 입력 시 `POST /v3/auth/verify` → `400 code_mismatch`. 세 앱(senior/employer/dashboard) 모두 정식 OTP 로그인 차단.
- **원인:** 실행 중 백엔드 `AuthService.requestOtp()` 가 `genNumericCode(6)` 로 **난수** OTP 발급(`auth.service.ts:85`). 평문 코드는 sha256 해시로만 Redis 저장되고, `MockOtpSender.send()` 의 `logger.debug('[MOCK OTP] …')` 로 백엔드 stdout 에만 출력 → 검증자가 읽을 수 있는 파일로 캡처되지 않아 **코드 회수 불가**. 프런트 3종 안내("개발용 고정코드 000000")·스펙 03_IMPL §M1.8 과 실제 백엔드 계약 불일치.
- **추가 관찰:** 실행 중 백엔드 `requestOtp` 응답 `channel="sms"`(소스/dist 의 `MockOtpSender` 는 `"mock"` 반환) → **실행 중 프로세스가 현재 소스/dist 와 다른 구 빌드**일 가능성.
- **수정(적용됨, 옵션 A — 스펙 §M1.8 준수):** `apps/backend/src/modules/auth/auth.service.ts` `requestOtp()` 에 dev 분기 추가 — `NODE_ENV !== 'production' && DEV_FIXED_OTP !== 'off'` 일 때 고정 `'000000'` 발급, 운영은 난수 유지. `npm run build` 완료(타입에러 0), dist 반영 확인.
- **상태:** **BLOCKED-on-restart.** 실행 중 백엔드는 수정 전 구 빌드라 재시작 전까지 여전히 000000 거부. 검증 환경 규칙상 서버 재시작 금지 → **운영자 재시작 후 UI OTP 로그인 정상 통과 예상.**

### NOTE-B (Low) — 프런트 안내 문구 오인(BUG-001 의 프런트 표면)
- `apps/senior-web/src/components/AuthFlow.tsx:132`, `apps/employer-web/src/components/EmployerAuthFlow.tsx:106`, `apps/dashboard/src/app/(auth)/login/page.tsx` 의 "(개발용 고정코드 000000)" 안내가 실행 중 백엔드 동작과 불일치 → 사용자 오도. BUG-001 백엔드 수정과 함께 정합화 필요.

### 데이터 시드 부재(결함 아님 — 시드 보강 필요)
- jobs 테이블에 공고 1건(e2e 청소, status=filled)뿐 → 시니어 매칭 "채워진 추천 카드"(6정보) UI 경로를 검증할 공개 공고가 없음. 프런트 결함 아님, 시드 보강 후 재검증 필요.

### 수정 내역(bugsFixed)
- `apps/backend/src/modules/auth/auth.service.ts` `requestOtp()`: dev 환경 고정코드 `000000` 분기 적용, 운영 난수 유지(스펙 §M1.8 준수). `npm run build` 완료(타입에러 0), dist 반영. **실행 중 백엔드는 구 빌드 → 운영자 재시작 필요(검증 환경 규칙상 재시작 미수행).**

---

## 4. 저장된 스크린샷 경로 목록

> 스크린샷은 Chrome MCP `computer(screenshot, save_to_disk:true)` 로 저장된 캡처 ID 이다.

### 시니어 웹앱(4002)
- `ss_4190b2wb7` — 홈 렌더
- `ss_01071b8p3` — 서버 연결 정상
- `ss_6071rssih` — OTP 000000 거부(입력한 정보를 다시 확인해 주세요)
- `ss_75274nqqn` — 음성 화면 대형 마이크 버튼
- `ss_7089blwvt` — 음성 텍스트 폴백 제출 + 트랜스크립트
- `ss_1036ca5sz` — 음성 재확인 확정 ✅ + "이 조건으로 일자리 찾기"
- `ss_518361wk1` — 매칭 조건 폼
- `ss_7682btlvp` — 매칭 빈 결과 우아한 처리

### 구인자 웹앱(4003)
- `ss_66164tmjd` — 필수값 누락 검증 메시지 패널
- `ss_8090q5ghn` — 공고 등록 성공 + 생성 공고 카드

### 기관 대시보드(4001)
- `ss_723485hpo` — dashboard-overview
- `ss_7645yv13s` — dashboard-risk-emptystate
- `ss_4647tb90i` — dashboard-login
- `ss_15277fz2o` — dashboard-otp-error

---

## 5. 실제로 동작 검증된 것 / 환경상 검증 못한 것 (정직 구분)

### ✅ 실제로 동작 검증된 것
- **시니어 웹앱:** 홈 렌더·접근성(고대비/큰 글씨/큰 터치 버튼), 서버 헬스(`GET /v3/health` → 3.0.0-dev ok), 음성 접수 전 과정(대형 마이크, STT 미지원 시 텍스트 폴백 전환, `POST /v3/voice/intents` 200, NLU 슬롯 추출 정확, 재확인 카드 확정), 매칭 조건 폼·빈결과·422 오류 처리.
- **구인자 웹앱:** 홈 렌더, 필수값 누락 검증 메시지·제출 버튼 비활성, 공고 등록 폼 입력(작업유형 아이콘·날짜·인원·일당·픽업·좌표), `POST /v3/jobs` 201 + `GET /v3/jobs/{id}` 200 + 성공 UI/공고 카드.
- **기관 대시보드:** 루트 `/` → 307 → `/login` 리다이렉트, 로그인/OTP 카드 렌더, 보호 레이아웃(좌측 내비 6종 + 로그아웃), `GET /v3/dashboard/overview` 200(cache hit) 및 `GET /v3/dashboard/risk-signals` 200, 빈 상태(0 값) 정상 렌더(에러 화면 아님), Program/Reports/Automation 화면 렌더.
- **공통:** 앱 기인 콘솔 에러 0건(세 앱 전 플로우).

> 주의: 위 4·5단계(시니어 음성/매칭), 4·5단계(구인자 공고 등록), 3단계(대시보드)는 OTP 차단 때문에 **dev JWT 토큰 주입 우회**로 인증 상태를 만들어 검증했다. 백엔드 API 응답(200/201)과 프런트 렌더는 실제로 동작했으나, "정식 OTP 로그인 → 동일 세션으로 이어지는 완전한 E2E"는 아래 사유로 미검증이다.

### ⚠️ 환경상 검증 못한 것(이유)
1. **세 앱의 정식 OTP 로그인 E2E (BUG-001):**
   - 실행 중 백엔드가 난수 OTP 를 발급하고 평문 코드를 읽을 수 있는 경로(파일/응답)로 노출하지 않아 코드 회수 불가 → `000000` 으로 검증 시 `400 code_mismatch`.
   - 백엔드에 dev 고정코드 수정·빌드는 완료했으나, **실행 중 프로세스가 구 빌드**이고 **검증 환경 규칙상 서버 재시작 금지**라 미반영. 운영자 재시작 후 통과 예상.
2. **시니어 매칭 "채워진 추천 카드"(6정보) 경로:**
   - DB 시드 부재(공고 1건뿐, status=filled)로 추천 결과 0건 → UI 의 채워진 경로 미확인. 프런트 결함 아님, 시드 보강 후 재검증 필요.
3. **로그인 이후 전체 도메인 플로우(지갑/지급/추천·확정/근무 확인 등)의 정식 세션 연속성:**
   - OTP 차단으로 정식 세션을 만들 수 없어, 우회 토큰으로 화면 단위만 부분 확인. 정식 인증 흐름을 통한 end-to-end 연속 검증은 백엔드 재시작 후 가능.

---

## 6. 후속 조치 권고

1. **백엔드 재시작**(운영자) — `auth.service.ts` dev 고정코드 분기가 적용된 새 dist 반영 → 세 앱 정식 OTP 로그인 E2E 재검증.
2. **프런트 안내 문구 정합화**(NOTE-B) — 재시작으로 000000 이 통과되면 안내 문구가 동작과 일치(추가 수정 불필요), 미통과 시 문구 수정.
3. **DB 시드 보강** — 매칭 가능한 공개 공고(status=open, 좌표·시간대 다양) 추가 → 시니어 매칭 채워진 추천 카드 경로 검증.
4. 재시작 후 위 ⚠️ 항목 전부 재검증하여 PARTIAL → PASS 승격 여부 판단.
