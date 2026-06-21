# 틈새알바 — 지방 시니어 일자리 AI/ICT 자동화 운영 인프라 TRD

| 항목 | 내용 |
|---|---|
| 문서 종류 | Technical Requirements Document (TRD) |
| 제품 정의 | 지방 시니어 일자리 AI/ICT 완전 자동화 운영 인프라 |
| 대상 플랫폼 | 시니어 Android 앱 / 구인자 Android 앱 / 자동화 관제·리포트 대시보드 / AI 자동 접수·인증 모듈 / 백엔드 / 리포팅 |
| 문서 버전 | v3.0 |
| 작성일 | 2026-06-15 |
| 선행 문서 | 01_PRD_틈새알바_v2_운영인프라.md |
| 변경 이력 | v2.0 — 운영기관·센터·전화/방문 접수·운영자 콘솔·출근/통근·리포팅·컴플라이언스 케이스 중심으로 아키텍처와 데이터 모델 재설계 |
| | v3.0 — AI/ICT 완전 자동화 아키텍처로 재설계: AI 음성 자동 접수·챗봇 온보딩, AI 자동 매칭·자동 확정, GPS 지오펜싱·QR·생체 자동 인증, 자동 정산·자동 지급, AI 룰엔진 자동 판정, 운영자 웹 콘솔 → 자동화 관제·리포트 대시보드로 전환 |

---

## 1. 목적과 범위

본 문서는 틈새알바를 "앱 기반 단기 알바 매칭 서비스"가 아니라 **지방 시니어 일자리 운영 인프라**로 구현하기 위한 기술 요구사항을 정의한다.

v3.0의 핵심 변경점은 다음과 같다.

1. 접수→매칭→통근·출근 확인→지급 전 과정을 **AI/ICT로 완전 자동화**하는 것이 프로젝트 목적으로 확정된다.
2. AI 음성 대화형 자동 접수·챗봇 온보딩(STT+NLP)으로 시니어 프로필·조건을 자동 구조화한다.
3. AI 자동 매칭·자동 확정(스코어 기반, 사람 개입 없음)을 목표로 한다.
4. 통근은 자동 통근 배정 + GPS 지오펜싱·비콘·QR 자동 탑승 인증으로 처리한다.
5. 출퇴근은 GPS 지오펜싱 + QR/안면(생체) 자동 인증으로 처리한다.
6. 복지·세무는 AI 룰엔진 자동 판정·자동 안내, 자동 원천세 계산, 자동 서식 생성·전자제출 연동으로 처리한다. 사람 검토는 극소수 예외 자동 에스컬레이션만 허용한다.
7. 지급은 자동 정산·자동 지급(PG/펌뱅킹/에스크로 자동화)을 정식 목표로 한다.
8. 운영자 역할은 관제·예외처리·리포트 확인으로 축소되며, 웹 콘솔은 **자동화 관제·리포트 대시보드**로 전환된다.
9. B2G 리포팅, 사업별 예산/성과/증빙 데이터 모델은 자동 생성·자동 배포 기반으로 유지한다.

---

## 2. 아키텍처 결정 기록

### ADR-01. 클라이언트 구성: Android 앱 + 자동화 관제·리포트 대시보드

시니어와 구인자는 Android 앱을 우선 지원한다. 실제 구매자와 운영기관(지자체·센터·농협·복지관)에게는 **자동화 관제·리포트 대시보드**를 제공한다. 이 대시보드는 대리 등록·전화 접수·수동 배정 기능을 제거하고, 자동화 시스템 모니터링·예외처리·리포트 조회 전용으로 동작한다. 시니어 앱에는 AI 음성 자동 접수(STT+NLP) 및 챗봇 온보딩이 내장된다.

| 클라이언트 | 기술 | 역할 |
|---|---|---|
| 시니어 앱 | Kotlin, Jetpack Compose | AI 음성 자동 접수, 챗봇 온보딩, 일정, 복지 위험 자동 안내(TTS) |
| 구인자 앱 | Kotlin, Jetpack Compose | 공고 등록, 지원자 확정, 자동 출근 인증 확인, 지급 기록 |
| 자동화 관제·리포트 대시보드 | React 또는 Next.js | 자동화 상태 모니터링, 예외처리, 자동 리포트 조회·다운로드 |

### ADR-02. 백엔드: NestJS 모듈러 모놀리스 우선

초기에는 MSA보다 NestJS 기반 모듈러 모놀리스가 적절하다. 운영 도메인이 빠르게 바뀔 가능성이 높고, 데이터 정합성과 감사 로그가 중요하기 때문이다.

도메인 모듈:
- Auth/RBAC
- Partner/Center
- User/Profile
- Intake (AI 자동 접수)
- Job/Program
- Match (AI 자동 매칭·자동 확정)
- Attendance (자동 인증)
- Transport (자동 통근 배정·자동 탑승 인증)
- Welfare/Tax Rule (AI 룰엔진)
- Compliance Case (자동 판정·자동 에스컬레이션)
- Filing Draft (자동 서식 생성·전자제출)
- Payment Record (자동 정산·자동 지급)
- Trust/Incident
- Report/Billing (자동 생성·자동 배포)
- Audit

### ADR-03. 위치/통근: PostGIS + AI 자동 통근 배정 + 지오펜싱 자동 탑승 인증

농촌 작업지는 주소가 불명확한 경우가 많으므로 PostGIS 위경도 기반 질의를 사용한다. 픽업과 통근은 AI 자동 통근 배정 알고리즘이 집결지·차량을 자동 할당한다. 실제 탑승 여부는 GPS 지오펜싱·비콘·QR 자동 인증으로 확인한다. 사람에 의한 집결지·차량 배정 보정은 제거한다.

### ADR-04. 복지·세무: AI Rule Engine + Auto Decision + 예외 자동 에스컬레이션

복지 위험 판정은 AI 룰엔진이 자동으로 수행한다. 시스템은 룰 버전을 기반으로 자동 판정하고, 결과를 TTS/앱 알림으로 자동 안내한다. 극소수 예외 케이스만 자동 에스컬레이션을 통해 관제 담당자에게 전달된다. 운영자 수동 검토(Manual Review)는 자동 에스컬레이션 수신 후 처리하는 방식으로만 허용한다.

### ADR-05. 전자제출/정산: 자동 정산·자동 지급 정식 목표

자동 정산·자동 지급(PG/펌뱅킹/에스크로 자동화)을 정식 목표로 상향한다. 구현 순서는 다음과 같다.

1. 지급 기록 자동 생성
2. 일용근로 원천세 자동 계산
3. 신고/산재/보험 관련 서식 자동 초안 생성
4. 자동 증빙 보관 (운영자 검토 단계 제거)
5. 외부기관 전자 제출 자동 연동
6. 에스크로/펌뱅킹 자동 정산·자동 지급

---

## 3. 시스템 구성도

```text
┌──────────────────────────────────────────────┐
│ 시니어 Android 앱                              │
│ - AI 음성 자동 접수 (STT+NLP 자동 구조화)       │
│ - 챗봇 온보딩 / 일정 / 복지 위험 자동 안내(TTS) │
└──────────────┬───────────────────────────────┘
               │ HTTPS
┌──────────────▼───────────────────────────────┐
│ API Gateway / BFF                             │
│ - Auth / RBAC / Validation                    │
└───────┬──────────┬────────────────────────────┘
        │          │
┌───────▼───┐  ┌───▼──────────────────────────────────┐
│ 구인자 앱 │  │ 자동화 관제·리포트 대시보드              │
│ - 공고    │  │ - 자동화 상태 모니터링                  │
│ - 자동출근│  │ - 예외 케이스 처리                      │
│   인증확인│  │ - 자동 리포트 조회·다운로드              │
│ - 지급기록│  └──────────────────────────────────────┘
└───────┬───┘
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│ NestJS Application                                       │
│                                                         │
│ [AI 자동 접수·매칭 엔진]                                  │
│   STT/NLP 자동 구조화 → AI 자동 매칭·자동 확정             │
│                                                         │
│ [자동 통근·인증]                                          │
│   자동 통근 배정 → 지오펜싱/비콘/QR 자동 탑승 인증          │
│   GPS 지오펜싱 + QR/생체 자동 출퇴근 인증                   │
│                                                         │
│ [AI 룰엔진 자동 판정]                                     │
│   복지·세무 자동 판정 → 자동 안내(TTS) → 예외 에스컬레이션   │
│                                                         │
│ [자동 정산·자동 지급]                                     │
│   자동 서식 생성 → 자동 전자제출 → PG/펌뱅킹/에스크로 자동화  │
│                                                         │
│ Partner Center Program Intake Job Match                 │
│ Attendance Transport Welfare Tax Compliance             │
│ FilingDraft PaymentRecord Trust Report Audit            │
└──────────────────────────┬──────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────┐
│ PostgreSQL + PostGIS                                     │
│ Redis Queue / Cache                                      │
│ Object Storage                                          │
│ Data Mart / Report Snapshot                             │
└───────────┬────────────┬────────────┬────────────────────┘
            │            │            │
            ▼            ▼            ▼
      STT Provider   Map Provider   External Services
      Google/Clova   Naver Map      국세청/공단/보험/PG
      (자동 접수)    (자동 배정)    (자동 전자제출/자동 지급)
```

---

## 4. 핵심 데이터 흐름

### 4.1 AI 음성 자동 접수 → AI 자동 매칭 → 자동 통근·출근 인증 → 자동 정산·지급

1. 시니어가 앱에서 음성을 입력하거나 챗봇 온보딩을 시작한다.
2. STT+NLP가 음성/입력을 분석하여 프로필·조건(가능한 작업, 피해야 할 작업, 통근 가능성, 희망 시간대)을 자동 구조화하고 `IntakeCase`를 자동 생성한다.
3. AI 자동 매칭 엔진이 스코어 기반으로 후보 공고를 선정하고 `Application`을 자동 확정한다(사람 개입 없음).
4. Transport 모듈이 GPS/PostGIS 기반으로 통근 경로를 자동 배정하고 `TransportAssignment`를 자동 생성한다.
5. 출근 당일 GPS 지오펜싱·비콘·QR이 탑승 여부를 자동 인증하고 `boarding_status`를 갱신한다.
6. 작업지 도착 시 GPS 지오펜싱 + QR/생체(안면) 인증이 출근을 자동 기록(`AttendanceCheck`)한다.
7. 퇴근 시 동일 방식으로 자동 퇴근 인증이 완료된다.
8. `WorkCompletion`이 자동 생성되고 정산 파이프라인이 트리거된다.
9. 에스크로/펌뱅킹 자동 정산이 실행되어 `PaymentRecord`(auto_paid)가 생성된다.
10. `WageRecord`와 `ReportSnapshot`이 자동 갱신된다.

### 4.2 앱 음성 검색 → 지원

1. 시니어 앱에서 음성을 입력한다.
2. 온디바이스 STT를 우선 사용하고 실패/저신뢰 시 클라우드 STT로 폴백한다.
3. NLP가 시간, 작업, 거리, 접근성 조건을 추출한다.
4. AI 자동 매칭 엔진이 위치, 작업, 통근, 작업 제약, 공고 상태를 기준으로 후보를 스코어링하고 자동 확정한다.
5. 복지·신뢰 사전 검사는 AI 룰엔진이 자동 수행하며, 안전 판정 시 지원이 자동 생성된다.

### 4.3 AI 룰엔진 자동 판정 → 자동 안내 → 예외 자동 에스컬레이션

1. 지원 또는 지급 기록 생성 시 AI Welfare/Tax Rule Engine이 룰을 자동 평가한다.
2. 위험 수준이 `warn` 이상이면 `ComplianceCase`를 자동 생성한다.
3. 시니어에게 쉬운 문구와 TTS로 자동 안내한다.
4. 위험 수준이 `block` 이상이면 AI 룰엔진이 자동 판정(auto_resolved)을 시도하며, 자동 판정이 불가한 극소수 케이스만 `exception_escalated` 상태로 관제 담당자에게 자동 에스컬레이션된다.
5. 관제 담당자는 에스컬레이션 수신 후 예외처리 결과를 기록한다. 일반 케이스의 운영자 직접 검토는 없다.

### 4.4 리포트 자동 생성·자동 배포

1. 사업/센터/기간별 이벤트가 `MetricEvent`로 적재된다.
2. 배치 작업이 `MetricSnapshot`을 자동 생성한다.
3. 월간 리포트가 자동 생성되어 PDF/CSV로 자동 배포된다.
4. 관제 담당자는 대시보드에서 리포트를 조회·다운로드한다.
5. 리포트 생성 이력은 `ReportJob`과 `AuditLog`에 자동 기록된다.

---

## 5. 데이터 모델

```text
PartnerOrg(
  id, org_type[local_gov|center|nonghyup|welfare_center|cooperative],
  name, region_code, contact, created_at
)

Center(
  id, partner_org_id FK, name, address, lat, lng,
  operating_hours, phone, status
)

OperatorUser(
  -- 관제 담당자: 자동화 시스템 모니터링·예외처리·리포트 조회 권한 보유
  id, center_id FK, name, phone,
  role[admin|monitor|exception_handler|viewer],
  auth_provider, status, created_at
)

Program(
  id, partner_org_id FK, center_id FK nullable,
  program_name, program_type[b2g|b2b|pilot|private],
  budget_ref, period_start, period_end,
  fee_policy[waived|flat|subscription|program_contract],
  status
)

User(
  id, user_type[senior|employer|guardian|operator],
  name, phone, birth_year nullable,
  primary_region_code, created_at, status
)

SeniorProfile(
  user_id FK,
  center_id FK nullable,
  receives_basic_pension bool nullable,
  health_insurance_dependent bool nullable,
  welfare_check_answers jsonb,
  avoid_work_types text[],
  preferred_work_times text[],
  mobility_level[walk|pickup_needed|own_car|unknown],
  guardian_user_id FK nullable,
  note_encrypted text
)

EmployerProfile(
  user_id FK,
  business_name, business_reg_no nullable,
  biz_type[farm|orchard|restaurant|shop|public|other],
  center_id FK nullable,
  default_site_lat, default_site_lng,
  default_pickup_point
)

ConsentRecord(
  id, user_id FK,
  consent_type[privacy|sensitive|welfare_notice|tax_notice|guardian_share],
  version, accepted bool, accepted_at,
  channel[app|voice_ai|chatbot|auto]
)

IntakeCase(
  -- AI 자동 접수 산출물: STT+NLP가 자동 생성
  id, center_id FK, operator_id FK nullable,
  user_id FK nullable,
  source[ai_voice|chatbot|app],
  request_text, desired_work_date, desired_work_type,
  nlp_extracted_conditions jsonb,
  status[open|matched|closed|cancelled],
  created_at
)

Job(
  id, employer_id FK, center_id FK nullable, program_id FK nullable,
  title, work_type, wage_per_day, work_date, start_time, hours,
  headcount, site_lat, site_lng, site_description,
  pickup_required bool, pickup_point, pickup_time,
  accessibility_tags text[],
  channel[private|center|b2g],
  status[draft|pending_review|open|filled|done|cancelled],
  created_by_user_id FK, approved_by_operator_id FK nullable,
  created_at
)

Application(
  id, job_id FK, senior_id FK,
  source[ai_match|voice|app],
  status[applied|confirmed|waitlisted|done|cancelled|no_show],
  auto_confirmed bool default true,
  confirmed_at, cancel_at, cancel_reason,
  welfare_case_id FK nullable
)

TransportRoute(
  id, center_id FK, job_id FK,
  route_name, vehicle_ref nullable, driver_name nullable,
  pickup_point, pickup_time,
  auto_assigned bool default true,
  status[planned|active|completed|cancelled]
)

TransportAssignment(
  id, route_id FK, application_id FK,
  boarding_status[planned|auto_boarded|missed|cancelled],
  -- 자동 인증: GPS 지오펜싱·비콘·QR 기반
  auth_method[geofence|beacon|qr|auto],
  auth_evidence_ref nullable, checked_at
)

AttendanceCheck(
  id, application_id FK, job_id FK,
  check_type[start|end|manual_adjust],
  method[geofence|qr|biometric|auto],
  checked_by_user_id FK nullable, checked_at,
  lat nullable, lng nullable, evidence_ref nullable
)

WorkCompletion(
  id, application_id FK, job_id FK,
  status[completed|partial|disputed|cancelled],
  confirmed_by_user_id FK nullable, confirmed_at, note
)

PaymentRecord(
  id, application_id FK, payer_employer_id FK, senior_id FK,
  gross_amount, tax_amount, net_amount,
  payment_method[bank_transfer|escrow|auto|pg],
  payment_status[pending|recorded|auto_paid|failed],
  paid_at nullable, evidence_ref nullable
)

WageRecord(
  id, senior_id FK, application_id FK, work_date,
  amount, income_type[daily_wage], year,
  source_payment_record_id FK,
  created_at
)

RuleVersion(
  id, rule_domain[basic_pension|health_dependent|daily_wage_tax|trust],
  year, version, effective_from, effective_to nullable,
  rule_json jsonb, source_url, note
)

ComplianceCase(
  id, case_type[welfare_warn|tax_review|insurance_review|license_review],
  user_id FK nullable, job_id FK nullable, application_id FK nullable,
  rule_version_id FK nullable,
  severity[info|warn|block|exception_escalated],
  status[open|user_confirmed|auto_resolved|exception_escalated|dismissed],
  message, auto_resolution_detail jsonb nullable,
  created_at, resolved_at nullable
)

FilingDraft(
  id, job_id FK, employer_id FK,
  filing_type[daily_wage_statement|industrial_accident|insurance],
  status[auto_draft|auto_submitted|failed|not_supported],
  file_ref nullable, created_at, submitted_at nullable
)

TrustIncident(
  id, application_id FK,
  incident_type[cancel|no_show|late|dispute],
  reason[health|transport|contact_fail|unknown|other],
  status[reported|auto_assessed|excused|confirmed],
  penalty_delta int default 0,
  created_at
)

BillingLedger(
  id, partner_org_id FK nullable, center_id FK nullable,
  program_id FK nullable, employer_id FK nullable,
  job_id FK nullable,
  item_type[subscription|program_fee|processing_fee|waiver|transport_addon],
  amount, status[pending|charged|waived|paid],
  created_at
)

MetricEvent(
  id, event_type, center_id FK nullable, program_id FK nullable,
  job_id FK nullable, application_id FK nullable,
  payload jsonb, occurred_at
)

MetricSnapshot(
  id, center_id FK nullable, program_id FK nullable,
  period_start, period_end,
  metrics jsonb, created_at
)

ReportJob(
  id, center_id FK nullable, program_id FK nullable,
  report_type[monthly|audit|settlement|performance],
  period_start, period_end,
  status[pending|generated|failed],
  file_ref nullable,
  requested_by_operator_id FK nullable,
  auto_generated bool default true,
  created_at
)

AuditLog(
  id, actor_user_id FK nullable, actor_role,
  action, entity_type, entity_id,
  before_hash nullable, after_hash nullable,
  ip_addr nullable, created_at
)
```

---

## 6. API 설계

### 6.1 운영기관/센터

| Method | Endpoint | 설명 |
|---|---|---|
| POST | `/v2/partner-orgs` | 운영기관 생성 |
| POST | `/v2/centers` | 센터 생성 |
| GET | `/v2/centers/{id}/dashboard` | 센터 자동화 관제 대시보드 |
| POST | `/v2/programs` | B2G/B2B 사업 생성 |
| GET | `/v2/programs/{id}/metrics` | 사업별 지표 조회 |

### 6.2 AI 자동 접수·온보딩

| Method | Endpoint | 설명 |
|---|---|---|
| POST | `/v2/intake/ai-voice` | AI 음성 자동 접수 (STT+NLP 자동 구조화) |
| POST | `/v2/intake/chatbot` | 챗봇 온보딩 자동 접수 |
| PUT | `/v2/seniors/{id}/work-profile` | 작업 가능/회피 조건 업데이트 |
| POST | `/v2/intake-cases/{id}/auto-match` | 접수 건 기반 AI 자동 매칭 트리거 |

### 6.3 공고·AI 자동 매칭

| Method | Endpoint | 설명 |
|---|---|---|
| POST | `/v2/jobs` | 공고 생성 |
| POST | `/v2/jobs/{id}/approve` | 공고 승인 |
| POST | `/v2/match/auto` | AI 자동 매칭 실행 (스코어 기반 자동 확정) |
| POST | `/v2/match/search` | 앱 공통 매칭 검색 |
| POST | `/v2/jobs/{id}/applications` | 지원 생성 |
| POST | `/v2/applications/{id}/confirm` | 지원 확정 (자동 확정 후 예외 처리용) |

### 6.4 자동 통근 배정·자동 탑승 인증

| Method | Endpoint | 설명 |
|---|---|---|
| POST | `/v2/transport-routes/auto-assign` | AI 자동 통근 배정 실행 |
| POST | `/v2/transport-routes` | 통근 노선 생성 (수동 보정 예외용) |
| POST | `/v2/transport-assignments/{id}/auto-board` | 자동 탑승 인증 (지오펜싱/비콘/QR) |

### 6.5 자동 출퇴근 인증·근무 완료

| Method | Endpoint | 설명 |
|---|---|---|
| POST | `/v2/applications/{id}/attendance/auto-start` | 자동 출근 인증 (지오펜싱+QR/생체) |
| POST | `/v2/applications/{id}/attendance/auto-end` | 자동 퇴근 인증 |
| POST | `/v2/applications/{id}/complete` | 근무 완료 자동 처리 |

### 6.6 복지·세무·자동 판정

| Method | Endpoint | 설명 |
|---|---|---|
| GET | `/v2/me/welfare-state` | 사용자 본인 위험 안내 상태 |
| POST | `/v2/compliance/auto-evaluate` | AI 룰엔진 자동 판정 실행 |
| GET | `/v2/compliance-cases/escalated` | 예외 에스컬레이션 케이스 목록 (관제 담당자용) |
| POST | `/v2/compliance-cases/{id}/resolve` | 예외 케이스 처리 완료 |
| GET | `/v2/tax/daily-wage-auto-calc` | 일용근로 원천세 자동 계산 |
| POST | `/v2/filing-drafts/auto-generate` | 서식 자동 초안 생성 |
| POST | `/v2/filing-drafts/{id}/auto-submit` | 서식 자동 전자제출 |

### 6.7 자동 정산·자동 지급·리포트

| Method | Endpoint | 설명 |
|---|---|---|
| POST | `/v2/payment-records/auto-settle` | 자동 정산·자동 지급 실행 (에스크로/펌뱅킹) |
| POST | `/v2/payment-records` | 지급 기록 수동 생성 (예외용) |
| POST | `/v2/reports/auto-generate` | 리포트 자동 생성 실행 |
| GET | `/v2/reports/{id}` | 리포트 상태/파일 조회 |
| GET | `/v2/billing-ledger` | 과금/면제 원장 조회 |

---

## 7. 핵심 로직

### 7.1 AI 자동 매칭 스코어

```text
matching_score =
  work_type_score * 0.25 +
  distance_score * 0.20 +
  schedule_score * 0.15 +
  accessibility_fit_score * 0.20 +
  transport_fit_score * 0.15 +
  trust_score * 0.05
```

스코어가 자동 확정 임계값(threshold) 이상이면 사람 개입 없이 자동 확정된다. 임계값 미달 시 다음 후보로 자동 순환한다.

### 7.2 AI 룰엔진 자동 판정·자동 에스컬레이션

```pseudo
evaluateWelfareRisk(user, newWageRecord):
  rules = loadActiveRuleVersions(year)
  ytdPlatformIncome = sum(WageRecord.amount where user and year)
  projectedIncome = ytdPlatformIncome + newWageRecord.amount
  answers = SeniorProfile.welfare_check_answers

  risk = ruleEngine.evaluate(projectedIncome, answers, rules)

  if risk.level == 'safe':
    return allow()
  if risk.level == 'warn':
    createComplianceCase(severity='warn')
    notifyUserViaTTS(risk.message)
    return allow_with_user_confirm()
  if risk.level == 'block':
    createComplianceCase(severity='block')
    auto_result = ruleEngine.tryAutoResolve(risk)
    if auto_result.resolved:
      updateComplianceCase(status='auto_resolved', detail=auto_result)
      return allow()
    else:
      updateComplianceCase(status='exception_escalated')
      notifyMonitorViaDashboard()
      return auto_resolve_or_escalate_exception()
```

주의: 이 로직은 법적 자격 판정이 아니라 자동 안내·자동 판정·예외 에스컬레이션 워크플로우이다.

### 7.3 취소·노쇼 자동 판정·자동 대체 인력 추천

```pseudo
onCancel(application, reason):
  delta = job.start_at - now
  if reason in ['health', 'transport']:
    createTrustIncident(status='auto_assessed', penalty_delta=0)
  elif delta >= 24h:
    createTrustIncident(status='confirmed', penalty_delta=0)
  elif delta >= 4h:
    createTrustIncident(status='confirmed', penalty_delta=-1)
  else:
    createTrustIncident(status='confirmed', penalty_delta=-2)
  autoRecommendReplacementWorkers(job)  -- 자동 대체 인력 추천

onNoShowReport(application):
  createTrustIncident(type='no_show', status='auto_assessed')
  autoRecommendReplacementWorkers(job)  -- 자동 대체 인력 추천 및 자동 재매칭 시도
```

### 7.4 리포트 자동 생성·자동 배포

```pseudo
generateMonthlyReport(center_id, period):
  metrics = aggregate(
    applications_done,
    no_show_count,
    cancelled_by_reason,
    unique_seniors,
    unique_employers,
    total_wage_recorded,
    public_private_channel_ratio,
    compliance_case_count,
    auto_resolved_count,
    exception_escalated_count,
    transport_usage,
    auto_pay_success_rate
  )
  file = renderPdfAndCsv(metrics)
  save ReportJob(status='generated', file_ref=file, auto_generated=true)
  autoDistribute(file, center_id)  -- 자동 배포
```

---

## 8. 보안·개인정보

### 8.1 역할 기반 권한

| 역할 | 권한 |
|---|---|
| Senior | 본인 정보, 일정, 지원, 위험 자동 안내 확인 |
| Employer | 본인 공고, 지원자, 자동 출근 인증 확인, 지급 기록 |
| Monitor | 자동화 시스템 상태 모니터링, 자동 리포트 조회 |
| ExceptionHandler | 자동 에스컬레이션 케이스 수신·처리 |
| CenterAdmin | 소속 센터 관제 대시보드, 리포트, 사업 관리 |
| PartnerAdmin | 기관 전체 프로그램/성과/정산 관리 |
| SystemAdmin | 시스템 설정, 룰 버전 관리, 전체 감사 로그 |

### 8.2 개인정보 최소화

- 재산 과세표준 등 민감한 구체 금액은 원칙적으로 저장하지 않는다.
- 필요한 경우 범주형 체크리스트로 위험 수준만 판단한다.
- 음성 원본은 STT 처리 후 즉시 삭제하거나 명시 동의 시에만 품질 개선 목적으로 보관한다.
- 동의·고지·자동 판정 이력은 별도 `ConsentRecord`, `ComplianceCase`로 보관한다.
- 생체 인증(안면) 데이터는 처리 즉시 삭제하고 인증 결과 해시만 `evidence_ref`로 보관한다.

### 8.3 감사 로그

다음 행위는 모두 `AuditLog`에 자동 기록한다.

- AI 자동 접수 생성 및 IntakeCase 생성
- AI 자동 매칭·자동 확정 결과
- 자동 탑승·출퇴근 인증 처리
- 복지 위험 자동 판정 결과 및 에스컬레이션
- 자동 정산·자동 지급 처리
- 리포트 자동 생성·배포
- 룰 버전 변경
- 예외 케이스 수동 처리 (에스컬레이션 수신 후)

---

## 9. 인프라와 DevOps

| 영역 | 요구사항 |
|---|---|
| 환경 | dev / staging / prod 분리 |
| DB | PostgreSQL + PostGIS, PITR 백업 |
| 큐 | Redis/BullMQ 또는 Cloud Tasks 기반 비동기 자동화 작업 |
| 파일 | 자동 서식 초안, 자동 출근 증빙, 자동 리포트 파일 Object Storage 보관 |
| 모니터링 | API p95, 앱 크래시, 자동 접수/자동 매칭/자동 출근/노쇼/자동 리포트 지표, 자동 지급 성공률 |
| 배포 | 백엔드 CI/CD, Android 내부 테스트 트랙, 관제 대시보드 자동 배포 |
| 데이터마트 | 자동 리포트용 집계 테이블 또는 별도 schema |

---

## 10. 테스트 전략

| 영역 | 테스트 |
|---|---|
| 접근성 | TalkBack, 글꼴 200%, 고대비, 터치 타깃, 쉬운 한국어 검수 |
| AI 자동 접수 | STT+NLP 정확도 측정, 자동 접수 중복 방지, 조건 구조화 정확도 검증 |
| AI 자동 매칭 | 위치, 작업, 시간, 접근성, 통근 조건 조합 테스트, 자동 확정 임계값 검증 |
| 복지 룰 | 연도별 RuleVersion 경계값 테스트, 자동 판정 정확도, 고지 문구 검수 |
| 세무 자동 계산 | 일용근로 원천세 자동 계산 경계값 테스트 |
| 자동 출퇴근 인증 | 지오펜싱/QR/생체 인증 시나리오, 오프라인 임시 저장 테스트 |
| 자동 통근 배정 | 자동 탑승 인증, 미탑승 자동 감지, 지연, 픽업 취소 시나리오 |
| 자동 정산·지급 | 에스크로/펌뱅킹 자동 정산 정확도, 자동 지급 성공·실패 처리 |
| 자동 리포트 | 월간 자동 리포트 수치 정합성, CSV/PDF 자동 생성·배포 검증 |
| 권한 | 센터 간 데이터 접근 차단, 역할별 API 접근 테스트 |
| 감사 | 주요 자동화 행위 AuditLog 자동 생성 검증 |

---

## 11. Open Questions

1. 직업정보제공사업 신고로 충분한지, 유료직업소개사업 등록이 필요한지 확정해야 한다.
2. 지자체/센터가 구매 가능한 예산 항목과 계약 구조를 확인해야 한다.
3. 산재·보험·지급명세서의 자동 전자제출 가능 범위와 책임 소재를 확정해야 한다.
4. 통근 자동 배정 및 자동 탑승 인증의 법적 책임 주체를 확정해야 한다 (플랫폼·센터·외부 운송 파트너 자동 연계 구조).
5. 위험 안내 자동 생성 문구와 AI 판정 면책 고지는 노무사/세무사/법률 검토가 필요하다.
6. AI 음성 자동 접수 정확도 기준(최소 신뢰도 임계값)과 저신뢰 시 챗봇 폴백 정책을 확정해야 한다.
7. 생체(안면) 인증 도입 시 개인정보보호법상 민감정보 처리 동의 절차를 확정해야 한다.
8. AI 자동 매칭 결과에 대한 시니어 이의신청 프로세스(자동화 예외 처리)를 설계해야 한다.

---

## 12. 참고 출처

- 보건복지부, 2026년 기초연금 선정기준액: https://www.mohw.go.kr/board.es?act=view&bid=0027&list_no=1488478&mid=a10503010100
- 국세청, 일용근로소득 원천징수 계산 구조: https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7863&mi=6427
- 국민건강보험법 시행규칙, 피부양자 인정기준: https://www.law.go.kr/LSW/lumLsLinkPop.do?chrClsCd=010202&lspttninfSeq=69276
- 고용노동부/공공데이터포털, 직업정보제공사업자 현황 및 직업안정법 제23조: https://www.data.go.kr/data/15068779/fileData.do
