# 틈새알바 — 지방 시니어 일자리 자동화 운영 인프라 TRD

| 항목 | 내용 |
|---|---|
| 문서 종류 | Technical Requirements Document |
| 제품명 | 틈새알바 — 지방 시니어 일자리 자동화 운영 인프라 |
| 문서 버전 | v3.0 |
| 작성일 | 2026-06-15 |
| 대상 플랫폼 | 시니어 Android 앱 / 구인자 Android 앱 / 기관 관제 대시보드 / AI 자동화 백엔드 |
| 핵심 변경 | 접수·매칭·통근 확인·출근 확인·지급·보고를 시스템 외부에서 처리하는 구조에서 AI/ICT 자동화 구조로 전환 |

---

## 1. 기술 목표

v3.0의 기술 목표는 “앱 + 운영 보조”가 아니라 **AI 자동화 엔진 + ICT 증빙 + 자동정산 + 관제 대시보드**를 구축하는 것이다.

시스템은 다음 과정을 자동 처리해야 한다.

```text
음성/앱 접수 → AI 의도 분석 → 자동 매칭 → 통근 계획 → 탑승 확인 → 출근 확인 → 근무 완료 판정 → 지급 요청 → 증빙 보관 → 기관 리포트
```

### 1.1 자동화 원칙

1. 접수는 음성, 큰 버튼, 키오스크, QR/NFC를 통해 사용자가 직접 수행한다.
2. 매칭은 룰 기반 필터와 AI 점수화로 자동 처리한다.
3. 통근과 출근은 QR/NFC/GPS/BLE/시간대 데이터를 결합해 전자 증빙으로 처리한다.
4. 지급은 근무 완료 이벤트를 트리거로 자동 계산·요청·기록한다.
5. 기관 화면은 업무 입력 화면이 아니라 관제·정책 설정·성과 확인 화면이다.
6. 자동화 실패는 예외 이벤트로 기록하고 재시도·보류·알림 상태로 관리한다.

---

## 2. 아키텍처 결정 기록

### ADR-01. 클라이언트: Android Native 우선

시니어 접근성, TalkBack, TTS, 햅틱, NFC, 위치, 저사양 단말 대응을 위해 Kotlin + Jetpack Compose를 사용한다.

| 클라이언트 | 기술 | 목적 |
|---|---|---|
| 시니어 앱 | Kotlin, Jetpack Compose | 음성 신청, 큰 카드, 일정·통근·지급 확인 |
| 구인자 앱 | Kotlin, Jetpack Compose | 공고 등록, 확정 인원 확인, 전자 근무 완료 |
| 기관 관제 대시보드 | Next.js 또는 React | 자동화 상태, 성과, 예산, 리포트 |
| 공용 키오스크 옵션 | Android Tablet/Kiosk Mode | 앱 사용이 어려운 시니어의 직접 접수 보조 |

### ADR-02. 자동화 백엔드: NestJS + Domain Modules

도메인별 모듈을 분리한다.

- Auth/Identity
- Voice/NLU
- Job
- Match
- Mobility
- Attendance
- Welfare/Compliance
- Payout
- Trust/Risk
- B2G/Dashboard
- Notification
- Audit

### ADR-03. 위치·통근: PostGIS + Multi-signal Verification

작업지와 픽업 지점은 위경도 기반으로 관리한다. 단일 GPS만으로는 신뢰도가 낮을 수 있으므로 QR/NFC/BLE/시간대/위치 데이터를 조합한다.

### ADR-04. AI는 의사결정 자동화, 법적 판정은 보조

AI는 후보 추천, 위험 예측, 통근 계획, 자동 분류에 사용한다. 복지 자격의 최종 법적 판단을 대체하지 않는다. 시스템은 룰 버전과 안내 이력을 저장한다.

### ADR-05. 지급은 이벤트 기반·멱등 처리

근무 완료 이벤트가 발생하면 지급 요청이 생성된다. 지급 모듈은 멱등키, 재시도 큐, 지급 상태 머신으로 중복 지급을 방지한다.

---

## 3. 시스템 구성도

```text
┌────────────────────┐   ┌────────────────────┐   ┌────────────────────┐
│ 시니어 Android 앱   │   │ 구인자 Android 앱   │   │ 기관 관제 대시보드 │
│ 음성·TTS·QR/NFC    │   │ 공고·전자확인       │   │ 성과·예산·리포트   │
└─────────┬──────────┘   └─────────┬──────────┘   └─────────┬──────────┘
          │ HTTPS/FCM/NFC/GPS                 │                         │
          └───────────────────────┬───────────┴─────────────────────────┘
                                  ▼
                         ┌─────────────────┐
                         │ API Gateway     │
                         │ Auth/RBAC/Rate  │
                         └───────┬─────────┘
                                 ▼
┌──────────────────────────────────────────────────────────────────────┐
│ AI Automation Backend                                                 │
│ Voice/NLU · Match · Mobility · Attendance · Welfare · Payout · Audit │
└───┬────────────┬────────────┬────────────┬────────────┬─────────────┘
    ▼            ▼            ▼            ▼            ▼
PostgreSQL     Redis/BullMQ   Object        STT/TTS      PG/Banking
+ PostGIS      Queue/Cache    Storage       Provider     Provider
    │            │            │            │            │
    ▼            ▼            ▼            ▼            ▼
Rule Engine   Notifications  Proof Files   Voice Logs   Payout Ledger
```

---

## 4. 핵심 데이터 흐름

### 4.1 AI 음성 접수 흐름

1. 앱이 음성 입력을 캡처한다.
2. STT가 텍스트를 생성한다.
3. NLU가 시간, 작업, 거리, 선호, 회피조건을 추출한다.
4. 프로필·위치·룰 엔진과 결합한다.
5. 매칭 엔진이 후보를 계산한다.
6. 앱이 상위 후보를 큰 카드와 TTS로 제시한다.
7. 사용자가 원터치로 신청한다.

### 4.2 자동 매칭 흐름

1. `Job`과 `SeniorProfile`을 불러온다.
2. 하드 필터를 적용한다.
   - 날짜/시간
   - 거리/통근 가능성
   - 작업 회피조건
   - 복지 위험 상태
   - 신뢰 차단 상태
3. 점수 모델을 적용한다.
   - 거리 점수
   - 작업 적합성
   - 통근 성공 확률
   - 과거 완료 이력
   - 구인자 선호 조건
4. 후보를 상위 1~3개로 제한한다.
5. 확정 후 알림과 통근 계획을 생성한다.

### 4.3 통근 자동 확인 흐름

1. `MobilityPlan`이 픽업 지점·시간·탑승 수단을 생성한다.
2. 시니어 앱에 QR/NFC 탑승 토큰을 발급한다.
3. 탑승 시 `BoardingEvent`가 생성된다.
4. 차량 또는 장소의 GPS/BLE 신호를 결합한다.
5. 작업지 도착 지오펜스 진입 시 `ArrivalEvent`를 생성한다.
6. 미탑승 또는 지연은 위험 이벤트로 분류하고 대체 후보 탐색을 시작한다.

### 4.4 출근·근무 완료 자동 확인 흐름

1. 작업지 QR/NFC 스캔 또는 지오펜스 진입으로 `AttendanceEvent.check_in` 생성.
2. 근무 종료 시간대에 구인자 앱 전자확인 또는 작업지 QR 스캔으로 `check_out` 생성.
3. 시스템이 위치, 시간, 구인자 확인, 탑승 데이터를 조합해 `WorkCompletionProof` 생성.
4. 신뢰 점수와 지급 이벤트를 갱신한다.

### 4.5 지급 자동화 흐름

1. `WorkCompletionProof.status=verified`가 발생한다.
2. `PayoutEngine`이 세금·지원금·구인자 부담액·실지급액을 계산한다.
3. 지급 요청을 PG/은행 연동으로 전송한다.
4. 성공/실패 상태를 `PayoutLedger`에 기록한다.
5. 앱과 기관 대시보드에 지급 상태를 반영한다.

---

## 5. 기술 스택

| 영역 | 기술 | 비고 |
|---|---|---|
| Android | Kotlin, Jetpack Compose | 접근성·NFC·위치 최적화 |
| Web Dashboard | Next.js/React, TypeScript | 기관 관제·리포트 |
| Backend | NestJS, TypeScript | 도메인 모듈화 |
| DB | PostgreSQL + PostGIS | 위치·사업 데이터 |
| Cache/Queue | Redis + BullMQ | 알림·지급·재시도 |
| STT/TTS | Android SpeechRecognizer + Cloud STT/TTS | 온디바이스 우선, 폴백 |
| 지도 | Naver Map SDK/API | 국내 주소·위치 대응 |
| 인증 | 휴대폰 본인인증, JWT/OAuth2 | 역할 기반 접근제어 |
| 통근 확인 | QR, NFC, GPS, BLE optional | 복수 신호 검증 |
| 지급 | PG/펌뱅킹/오픈뱅킹 연동 검토 | 단계적 도입 |
| 관측성 | OpenTelemetry, structured logs | 자동화율·지급률·노쇼율 |

---

## 6. 논리 데이터 모델

```text
User(id, role[senior|employer|agency_admin], name, phone, birth_year,
     auth_status, created_at)

SeniorProfile(user_id, home_lat, home_lng, preferred_time_windows,
     avoid_work_types, mobility_preference, accessibility_needs,
     welfare_flags, payout_account_ref, tts_enabled, font_scale)

EmployerProfile(user_id, business_name, business_reg_no,
     biz_type, default_site_lat, default_site_lng, payout_method)

Agency(id, name, type[local_gov|center|nh|welfare_org], region_code)

B2GProgram(id, agency_id, program_name, budget_code,
     period_start, period_end, support_policy, report_template_id)

Job(id, employer_id, program_id, title, work_type, wage_per_day,
     work_date, start_time, end_time, headcount,
     site_lat, site_lng, pickup_required, accessibility_tags,
     status[open|matching|filled|done|cancelled], created_at)

VoiceIntent(id, user_id, raw_text, intent_type, extracted_slots_json,
     confidence, created_at)

MatchRecommendation(id, job_id, senior_id, score,
     distance_score, work_fit_score, mobility_score,
     welfare_risk_score, trust_score, status[shown|accepted|expired])

Application(id, job_id, senior_id,
     status[applied|confirmed|cancelled|no_show|completed],
     applied_at, confirmed_at)

MobilityPlan(id, application_id, pickup_point_lat, pickup_point_lng,
     pickup_time, vehicle_ref, route_seq, status[planned|boarding|arrived|failed])

BoardingEvent(id, mobility_plan_id, senior_id,
     method[qr|nfc|gps|ble], confidence, event_time, lat, lng)

AttendanceEvent(id, application_id, type[check_in|check_out],
     method[qr|nfc|gps|employer_confirm], confidence, event_time, lat, lng)

WorkCompletionProof(id, application_id,
     check_in_event_id, check_out_event_id, verification_score,
     status[pending|verified|rejected], created_at)

WageRecord(id, senior_id, job_id, gross_amount, taxable_amount,
     income_type[daily_wage], work_date, year, rule_version)

Payout(id, application_id, senior_id, employer_id,
     gross, tax, support_amount, employer_amount, net,
     status[pending|requested|paid|failed|held], idempotency_key, paid_at)

TrustScore(user_id, completed_jobs, no_show_count,
     cancellation_count, attendance_confidence_avg, score, updated_at)

RiskSignal(id, user_id, job_id, type[welfare|mobility|attendance|payout|safety],
     severity[info|warn|block], reason, auto_action, created_at)

WelfareRule(id, year, rule_key, threshold_value, formula_json, source_note, version)

AuditEvent(id, actor_type[user|system|external_api], actor_id,
     event_type, entity_type, entity_id, payload_hash, created_at)

DashboardMetric(id, agency_id, program_id, metric_key,
     metric_value, period_start, period_end, generated_at)
```

### 6.1 자동화 중심 데이터 설계 원칙

- 접수는 `VoiceIntent`와 사용자 직접 입력 이벤트로 저장한다.
- 후보 생성과 확정은 `MatchRecommendation`과 `Application` 상태로 관리한다.
- 이동은 `MobilityPlan`과 `BoardingEvent`로 관리한다.
- 출근과 퇴근은 `AttendanceEvent`로 관리한다.
- 근무 완료는 `WorkCompletionProof`로 검증한다.
- 지급은 `Payout`과 `AuditEvent`로 이력화한다.

---

## 7. API 설계

### 7.1 인증·프로필

| Method | Endpoint | 설명 |
|---|---|---|
| POST | `/v3/auth/otp` | 휴대폰 인증 요청 |
| POST | `/v3/auth/verify` | 인증 확인 |
| GET | `/v3/me` | 내 정보 조회 |
| PUT | `/v3/me/senior-profile` | 작업 선호·회피조건·통근 설정 |
| PUT | `/v3/me/employer-profile` | 구인자 사업자 정보 upsert |
| PUT | `/v3/me/payout-account` | 지급 계좌 토큰 등록 |

### 7.2 AI 접수·매칭

| Method | Endpoint | 설명 |
|---|---|---|
| POST | `/v3/voice/intents` | 음성 텍스트 → 의도/슬롯 추출 |
| POST | `/v3/match/auto-search` | 현재 사용자 조건 기반 자동 후보 조회 |
| POST | `/v3/jobs/{id}/apply` | 후보 수락·신청 |
| POST | `/v3/applications/{id}/confirm` | 자동 확정 상태 전환 |
| GET | `/v3/me/applications` | 시니어 본인 신청 목록·일정 조회 |
| POST | `/v3/applications/{id}/cancel` | 시니어 본인 신청 취소 |

#### 7.2.1 `GET /v3/me/applications` — 내 일정·신청 현황

- **위치**: `match` 모듈. 신규 `schedule.controller.ts`(`@Controller('me/applications')`)에 라우트 선언. 기존 `match.module.ts`에 등록.
- **허용 역할**: `senior`(본인 신청만). `actor.id`를 `seniorId` 필터로 강제 — 타인 신청 접근 불가.
- **필터**: `Application.status IN ('applied', 'confirmed')`, `seniorId = actor.id`.
- **정렬**: `job.workDate ASC`, `job.startTime ASC`.
- **성공 응답 `200 OK`**:

```json
{
  "applications": [
    {
      "applicationId": "a1b2c3d4-...",
      "status": "confirmed",
      "appliedAt": "2026-06-15T10:30:00+09:00",
      "confirmedAt": "2026-06-15T11:00:00+09:00",
      "job": {
        "jobId": "3f0c1a2b-...",
        "title": "사과 수확 도와주실 분",
        "workType": "harvest",
        "workDate": "2026-06-17",
        "startTime": "07:00",
        "endTime": "12:00",
        "wagePerDay": 90000,
        "pickupRequired": true,
        "siteAddress": "경북 안동시 풍산읍 …"
      }
    }
  ]
}
```

- **`ScheduleItem` 스키마**:

| 필드 | 타입 | 설명 |
|---|---|---|
| `applicationId` | `string` (UUID) | 신청 ID |
| `status` | `'applied' \| 'confirmed'` | 신청 상태 |
| `appliedAt` | `string` (ISO 8601) | 신청 시각 |
| `confirmedAt` | `string \| null` (ISO 8601) | 확정 시각, 미확정이면 `null` |
| `job.jobId` | `string` (UUID) | 공고 ID |
| `job.title` | `string` | 공고 제목 |
| `job.workType` | `MatchWorkType` | 작업 유형 enum |
| `job.workDate` | `string` (YYYY-MM-DD) | 작업 날짜 |
| `job.startTime` | `string` (HH:mm) | 시작 시간 |
| `job.endTime` | `string` (HH:mm) | 종료 시간 |
| `job.wagePerDay` | `number` | 일당(원, 서버 계산값) |
| `job.pickupRequired` | `boolean` | 픽업 여부 |
| `job.siteAddress` | `string \| null` | 작업지 주소(null 허용) |

- **구현 규약**: `application.findMany(seniorId=actor.id, status IN ['applied','confirmed'])` → 취합한 `jobId` 목록으로 `job.findMany()` 1회 → 메모리 매핑. N+1 쿼리 금지. `recommendations.service`의 user 조인 패턴과 동일한 batching 방식. 신규 `ScheduleService`(또는 `RecommendationsService`의 형제 메서드)로 분리.
- **상태코드**: `200`, `401`, `403`.
- **프론트 클라이언트** (`apps/senior-web/src/lib/api.ts`):
  ```ts
  export interface ScheduleItem {
    applicationId: string;
    status: 'applied' | 'confirmed';
    appliedAt: string;
    confirmedAt: string | null;
    job: {
      jobId: string;
      title: string;
      workType: MatchWorkType;
      workDate: string;
      startTime: string;
      endTime: string;
      wagePerDay: number;
      pickupRequired: boolean;
      siteAddress: string | null;
    };
  }
  export function listMySchedule(): Promise<{ applications: ScheduleItem[] }>
  // GET /v3/me/applications, { auth: true }
  ```

#### 7.2.2 `POST /v3/applications/{id}/cancel` — 시니어 본인 신청 취소

- **위치**: 기존 `application.controller.ts`에 라우트 추가(`@Post(':id/cancel')`). `ApplicationService.cancel()` 신규 메서드.
- **허용 역할**: `senior`(본인 신청만).
- **요청 Body DTO** (`CancelApplicationDto`):

```json
{ "reason": "sick" }
```

| 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|
| `reason` | `'sick' \| 'family' \| 'transport' \| 'other' \| string` | 선택 | 취소 이유 카테고리 또는 자유텍스트 |

- **`ApplicationService.cancel(actor, applicationId, reason?)` 처리 흐름**:
  1. 신청 조회 — 없으면 `404 Not Found`.
  2. `seniorId !== actor.id` — `403 Forbidden`.
  3. `decideApplicationTransition(status, 'cancelled')` 호출:
     - `noop`(이미 `cancelled`) — 멱등 `200` 동일 응답 반환.
     - `illegal`(`no_show` / `completed` 종단 상태) — `409 Conflict`.
     - `ok`(`applied` / `confirmed`) — 아래 처리 계속.
  4. `status = 'cancelled'`, `cancelReason = 'senior_cancel'`(기존 `CancelReason` enum), `closedAt = now()`.
  5. `AuditEvent('application.cancelled')` 기록.
  6. (선택) 이벤트 버스로 `application.cancelled` 발행(통근계획 취소 트리거 — M5 소유).

> ★ 상태머신 enum(`application.state-machine.ts`)의 `applied/confirmed → cancelled` 허용 전이는 기존 정의를 그대로 사용한다. 재정의·변경 금지.

- **성공 응답 `200 OK`**:

```json
{
  "applicationId": "a1b2c3d4-...",
  "status": "cancelled",
  "cancelReason": "senior_cancel",
  "closedAt": "2026-06-17T05:30:00+09:00"
}
```

- **상태코드**: `200`(성공·멱등), `403`(본인 아님), `404`(신청 없음), `409`(종단 상태 취소 불가).
- **프론트 클라이언트** (`apps/senior-web/src/lib/api.ts`):
  ```ts
  export function cancelApplication(
    applicationId: string,
    reason?: string,
  ): Promise<{ applicationId: string; status: ApplicationStatus; cancelReason: string; closedAt: string }>
  // POST /v3/applications/{id}/cancel, { auth: true }, body { reason? }
  ```

### 7.3 구인자 공고

| Method | Endpoint | 설명 |
|---|---|---|
| POST | `/v3/jobs` | 아이콘 기반 공고 생성 |
| GET | `/v3/jobs/mine` | 내 공고 목록 요약 (구인자 목록 내비게이션용) |
| GET | `/v3/jobs/{id}` | 공고 단건 조회 |
| GET | `/v3/jobs/{id}/recommendations` | AI 추천 후보 현황 |
| GET | `/v3/jobs/{id}/workers` | 공고별 근무자 목록 (출근·검증 상태 포함) |
| POST | `/v3/jobs/{id}/close` | 공고 종료 |
| POST | `/v3/applications/{id}/completion-confirm` | 근무 완료 전자확인 |

> **라우트 순서 주의**: `GET /v3/jobs/mine`은 반드시 `GET /v3/jobs/:id`보다 **먼저** 선언해야 한다. `ParseUUIDPipe`가 붙은 `:id` 파라미터 라우트가 먼저 등록되면 `"mine"` 문자열이 UUID 검증에 실패(400)하여 요청이 차단된다(`job.controller.ts` 라우트 선언 순서 규약).

#### 7.3.1 `GET /v3/jobs/mine` — 내 공고 목록 요약

- **허용 역할**: `employer`(본인 공고만), `system`.
- **필터**: `employer` 역할은 `where employerId = actor.id`. `system`은 전체.
- **정렬**: `workDate DESC, createdAt DESC`.
- **성공 응답 `200 OK`**:

```json
{
  "jobs": [
    {
      "id": "3f0c1a2b-...",
      "title": "사과 수확",
      "workType": "harvest",
      "workDate": "2026-06-17",
      "startTime": "07:00",
      "endTime": "12:00",
      "status": "matching",
      "headcount": 3,
      "confirmedCount": 2,
      "appliedCount": 1
    }
  ]
}
```

- **`JobSummary` 스키마**:

| 필드 | 타입 | 설명 |
|---|---|---|
| `id` | `string` (UUID) | 공고 ID |
| `title` | `string` | 공고 제목 |
| `workType` | `JobWorkType` | 작업 유형 |
| `workDate` | `string` (YYYY-MM-DD) | 작업 날짜 |
| `startTime` | `string` (HH:mm) | 시작 시간 |
| `endTime` | `string` (HH:mm) | 종료 시간 |
| `status` | `JobStatus` | 공고 상태 |
| `headcount` | `number` | 모집 인원 |
| `confirmedCount` | `number` | `Application.status === 'confirmed'` 집계 |
| `appliedCount` | `number` | `Application.status === 'applied'` 집계 |

- **구현 규약**: 공고별 application 카운트는 groupBy jobId 그룹 집계 1회로 처리(N+1 금지). 신청이 없으면 0 반환(LEFT JOIN 또는 서브쿼리 디그레이드).
- **상태코드**: `200`, `401`, `403`.

#### 7.3.2 `GET /v3/jobs/{id}/workers` — 공고별 근무자 목록

- **허용 역할**: `employer`(본인 공고), `agency_admin`, `system`. 타인 공고 employer는 `403`.
- **가시성 검증**: 기존 `GET /v3/jobs/{id}/recommendations`의 `assertVisible` 패턴 재사용 (`match.controller.ts` 또는 공용 가드).
- **필터**: `Application.status IN ('confirmed', 'completed', 'no_show')`.
- **정렬**: `confirmedAt ASC`.
- **PII 정책**: 시니어 실명·연락처 절대 비노출. `masking.maskKoreanName(user.name)`으로 마스킹("김○○" 형식).
- **성공 응답 `200 OK`**:

```json
{
  "jobId": "3f0c1a2b-...",
  "headcount": 3,
  "confirmedCount": 2,
  "workers": [
    {
      "applicationId": "a1b2c3d4-...",
      "seniorMaskedName": "김○○",
      "applicationStatus": "confirmed",
      "proofStatus": "verified",
      "verificationScore": 82,
      "confirmedAt": "2026-06-17T06:50:00+09:00"
    }
  ]
}
```

- **`JobWorker` 스키마**:

| 필드 | 타입 | 설명 |
|---|---|---|
| `applicationId` | `string` (UUID) | 신청 ID |
| `seniorMaskedName` | `string` | 마스킹된 이름 (실명 비노출) |
| `applicationStatus` | `ApplicationStatus` | `confirmed` \| `completed` \| `no_show` 등 |
| `proofStatus` | `ProofStatus \| null` | `WorkCompletionProof` 존재 시 그 status, 없으면 `null` |
| `verificationScore` | `number \| null` | `WorkCompletionProof.verificationScore`, 없으면 `null` |
| `confirmedAt` | `string \| null` | ISO 8601, 확정 시각 또는 `null` |

- **상태코드**: `200`, `401`, `403`(타인 공고), `404`(공고 없음).

### 7.4 통근·출근

| Method | Endpoint | 설명 |
|---|---|---|
| GET | `/v3/applications/{id}/mobility-plan` | 픽업·통근 계획 조회 |
| POST | `/v3/boarding-events` | QR/NFC/GPS 탑승 이벤트 생성 |
| POST | `/v3/attendance-events` | 출근/퇴근 이벤트 생성 |
| GET | `/v3/applications/{id}/completion-proof` | 근무 완료 증빙 조회 |

### 7.5 지급·컴플라이언스

| Method | Endpoint | 설명 |
|---|---|---|
| GET | `/v3/payouts/preview` | 지급·세금·지원금 계산 미리보기 |
| POST | `/v3/payouts/auto-request` | 근무 완료 기반 지급 요청 |
| GET | `/v3/me/wallet` | 지급 및 누적 소득 조회 |
| GET | `/v3/compliance/welfare-state` | 복지 위험 상태 조회 |

### 7.6 기관 관제 대시보드

| Method | Endpoint | 설명 |
|---|---|---|
| GET | `/v3/dashboard/overview` | 전체 자동화 현황 |
| GET | `/v3/dashboard/programs/{id}` | 사업별 성과·예산 |
| GET | `/v3/dashboard/risk-signals` | 위험 이벤트 현황 |
| GET | `/v3/reports/monthly` | 월간 리포트 생성 |
| GET | `/v3/reports/export` | CSV/PDF 다운로드 |

---

## 8. 핵심 알고리즘

### 8.1 음성 의도 추출

```pseudo
parseVoice(text, userProfile):
  normalized = normalizeDialect(text)
  slots = extractSlots(normalized)
  intent = classifyIntent(normalized)
  if confidence < threshold:
      return askConfirmationWithLargeChoices(slots)
  return VoiceIntent(intent, slots, confidence)
```

추출 슬롯:

- 날짜/시간: 오늘, 내일, 오전, 오후, 요일
- 작업: 수확, 선별, 청소, 설거지, 포장
- 거리: 가까운, 걸어서, 픽업 필요
- 작업강도: 앉아서, 서서, 무거운 짐 없음
- 지급 선호: 당일 지급, 계좌 지급

### 8.2 자동 매칭 점수

```pseudo
score =
  0.25 * distance_score +
  0.20 * work_fit_score +
  0.20 * mobility_success_score +
  0.15 * schedule_fit_score +
  0.10 * trust_score +
  0.10 * welfare_safety_score
```

하드 블록 조건:

- 시간 충돌
- 작업 회피조건과 충돌
- 통근 불가
- 복지 위험이 차단 상태
- 신뢰 점수 정책상 일시 제한

### 8.3 통근 성공 확률

```pseudo
mobility_success_score = f(
  distance_to_pickup,
  pickup_time_buffer,
  previous_boarding_success,
  route_reliability,
  weather_risk,
  vehicle_capacity
)
```

### 8.4 출근 검증 점수

```pseudo
verification_score =
  0.35 * qr_or_nfc_signal +
  0.25 * geofence_signal +
  0.20 * time_window_signal +
  0.20 * employer_confirm_signal

if verification_score >= 0.75:
  status = verified
elif verification_score >= 0.45:
  status = pending_auto_retry
else:
  status = rejected_or_no_show_candidate
```

### 8.5 지급 상태 머신

```text
pending → requested → paid
   │         │
   │         └→ failed → retrying → requested
   └→ held
```

- `idempotency_key = application_id + completion_proof_id`
- 중복 요청 방지
- 실패 원인 저장
- 지급 보류 시 사용자와 기관 대시보드에 상태 표시

---

## 9. 보안·개인정보

### 9.1 저장 원칙

- 계좌정보는 직접 저장하지 않고 토큰화한다.
- 음성 원본은 기본 저장하지 않으며, 품질개선 동의 시 제한 저장한다.
- 위치 데이터는 근무·통근 증빙 목적의 최소 범위로 저장한다.
- 복지 관련 데이터는 자가 입력 플래그와 위험 상태 중심으로 최소화한다.

### 9.2 접근제어

| 역할 | 권한 |
|---|---|
| Senior | 본인 신청, 일정, 통근, 지급, 소득 조회 |
| Employer | 본인 공고, 확정 인원, 근무 완료 확인, 지급 상태 조회 |
| AgencyAdmin | 사업별 집계, 자동화 상태, 보고서, 정책값 조회 |
| System | 자동 이벤트 생성, 지급 요청, 알림, 감사 로그 기록 |

### 9.3 감사 로그

다음 이벤트는 반드시 `AuditEvent`에 기록한다.

- 신청
- 매칭 후보 제시
- 확정
- 탑승
- 출근/퇴근
- 근무 완료 판정
- 지급 요청/성공/실패
- 복지 위험 알림
- 정책 룰 변경
- 보고서 생성

---

## 10. 장애·예외 처리

### 10.1 자동화 실패 유형

| 유형 | 예시 | 처리 |
|---|---|---|
| STT 실패 | 음성 인식 불확실 | 큰 선택지 재확인 |
| 통근 실패 | 미탑승·차량 지연 | 자동 알림, 대체 후보 탐색 |
| 출근 검증 실패 | QR 누락·GPS 불안정 | 다중 신호 재평가 |
| 지급 실패 | 계좌 오류·PG 오류 | 재시도 큐, 보류 상태 표시 |
| 복지 위험 | 기준 접근 | 신청 전 경고·확인·차단 정책 적용 |

### 10.2 자동 재시도 정책

- 지급·알림·외부 API는 큐 기반 재시도
- 중복 실행 방지를 위해 멱등키 사용
- 실패 이벤트는 대시보드에 집계
- 같은 원인 반복 시 정책값 조정 대상으로 표시

---

## 11. 기관 관제 대시보드 요구사항

기관 대시보드는 개별 접수·배정 업무 화면이 아니라 자동화 성과와 예외를 보는 화면이다.

### 11.1 화면 구성

| 화면 | 내용 |
|---|---|
| Overview | 오늘의 신청, 매칭, 통근, 출근, 지급 현황 |
| Program | 사업별 예산·참여자·근무 완료·지급 현황 |
| Map | 지역별 공고·참여자·통근 경로 |
| Risk | 복지·안전·통근·지급 위험 이벤트 |
| Automation | 자동화율, 실패율, 재시도 현황 |
| Reports | 월간/분기 보고서 자동 생성 |

### 11.2 핵심 지표

- 자동 신청 완료율
- AI 매칭 확정률
- 탑승 확인률
- 출근 확인률
- 근무 완료 검증률
- 지급 성공률
- 노쇼율
- 예산 집행률
- 사업별 참여자 수
- 고위험 알림 건수

---

## 12. 테스트 전략

| 영역 | 테스트 |
|---|---|
| 접근성 | TalkBack, 200% 글꼴, 고대비, 큰 터치 영역 |
| 음성 | 사투리, 저속 발화, 잡음, 재확인 흐름 |
| 매칭 | 거리·시간·작업강도·통근·복지 룰 경계값 |
| 통근 | QR/NFC/GPS/BLE 신호 조합, 미탑승, 지연 |
| 출근 | 지오펜스 오차, QR 누락, 시간대 검증 |
| 지급 | 세금 계산, 지급 실패, 재시도, 멱등성 |
| 대시보드 | 실시간 지표, 보고서 수치 정합성 |
| 보안 | 계좌 토큰화, 권한 분리, 감사 로그 |

---

## 13. 인프라·운영

- 국내 리전 클라우드 우선
- dev/staging/prod 분리
- PostgreSQL PITR 백업
- Redis 큐 모니터링
- 장애 알림: 지급 실패, 외부 API 실패, 알림 실패
- 대시보드 지표 캐싱
- 로그 개인정보 마스킹
- 룰 테이블 버전 관리

---

## 14. 미해결 이슈

1. 직업정보제공/직업소개 사업 지위 확정
2. 자동 지급 방식의 전자금융 규제 검토
3. 기관별 B2G 보고서 양식 표준화
4. QR/NFC/GPS 조합의 현장 정확도 PoC
5. STT 사투리·소음 정확도 평가
6. 복지 위험 룰의 연도별 업데이트 프로세스
7. 외부 신고·지급 API의 대행 가능 범위

---

## 15. v3.0 변경 요약

| v2.0 요소 | v3.0 요소 |
|---|---|
| 접수 업무 처리 | AI 음성·앱·키오스크 직접 접수 |
| 시스템 외부에서 후보 선택 | AI 자동 매칭·확정 |
| 시스템 외부에서 탑승/출근 기록 | QR/NFC/GPS/BLE 자동 이벤트 |
| 시스템 외부에서 지급 기록 | 이벤트 기반 자동 지급 원장 |
| 개별 업무 화면 | 관제·성과·리포트 대시보드 |
| AI 안내/메모 중심 | 감사 로그·룰 버전·전자 증빙 중심 |
