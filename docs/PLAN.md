# 틈새알바 — 상세 개발 실행 계획 (DEVELOPMENT PLAN)

| 항목 | 내용 |
|---|---|
| 문서 종류 | Development Execution & Schedule Plan |
| 제품명 | 틈새알바 — 지방 시니어 일자리 자동화 운영 인프라 |
| 문서 버전 | **v3.1** |
| 작성일 | 2026-06-18 |
| 기준 문서 | `PRD.md`, `TRD.md`, `IMPLEMENTATION.md`, `ROADMAP.md` |
| 관점 | **언제·어떤 순서로·얼마나 걸려·무엇을 개발하고 어떻게 검증하는가** — 일정·추정·**검증 골**·**개발 TODO**·추적 계층 |
| v2 변경 | 마일스톤별 **개발 TODO 체크리스트(§5)** 추가 — "무엇을 만드는지"를 실행 가능한 항목으로 명시 |
| v3 변경 | 마일스톤별 **검증 골(🎯)**과 **검증 체크박스(✅)** 추가 — 개발 단계마다 완료 체크 가능, 마일스톤 골로 개발 검증 |

---

## 1. 개요와 문서의 자리

### 1.1 목적

이 문서는 기존 4개 문서가 **채우지 않은 계층** — **시간**과 **실행 체크리스트**를 채운다.

- `PRD`: 무엇을/왜 (제품 요구)
- `TRD`: 어떻게 (기술 설계)
- `IMPLEMENTATION`: 무엇을 만드나 (마일스톤 M0~M9 상세 작업 분해·코드)
- `ROADMAP`: 언제·왜 단계가 열리나 (Phase 0~3 게이트)
- **`PLAN` (이 문서)**: **언제·어떤 순서로·얼마나 걸려 실행하며, 각 마일스톤에서 무엇을 개발하고 어떻게 완료를 검증하는가** (기간 추정·스프린트·크리티컬 패스·**검증 골**·**개발 TODO**·추적 cadence)

`IMPLEMENTATION`은 스스로 "전략 단계는 ROADMAP가 담당하고, 이 문서는 마일스톤 단위 작업 분해에 집중한다"(§0)라며 **시간 축을 의도적으로 비워 두었다.** 이 문서는 그 빈칸을 채우고, v2에서 **마일스톤별 개발 TODO**를 실행 체크리스트로 추가했으며, v3에서는 각 마일스톤에 **검증 골(🎯)과 검증 체크박스(✅)**를 더해 "개발이 끝났는지"를 데모·관측 가능한 기준으로 판정할 수 있게 보강한다.

### 1.2 비중복 원칙 (v3 조정)

이 문서는 다음을 **다시 서술하지 않는다.** 모두 교차참조로만 가리킨다.

| 재서술 금지 대상 | 원본 위치 |
|---|---|
| 코드 블록·DDL·API 구현 명세 | `TRD §6·§7`, `IMPL` 각 마일스톤 |
| 기능 요구·KPI 목록 | `PRD §2·§3`, `ROADMAP §7` |
| 의존성 그래프 원본 | `ROADMAP §8`, `IMPL §2` |
| 외부 의존성 Mock→실연동 항목 목록 | `IMPL §5` |
| 법무·제품 리스크 레지스터 | `ROADMAP §2.4·§4.5·§6`, `IMPL §7` |

> **v3 의도적 예외 (denormalization)**: §5 "마일스톤별 검증 골 & 개발 TODO"는 `IMPL`의 작업 분해를 **실행 가능한 체크리스트로 요약**하고, 각 마일스톤의 **검증 골(🎯)과 완료 판정 체크(✅)**를 명시한다. 이는 사용자 요구에 따른 의도적 결정이며, 코드·DDL·API 명세는 여전히 포함하지 않고 각 항목에서 `IMPL` 해당 마일스톤을 교차참조한다. 검증 골과 TODO는 "무엇을 개발하고 어떻게 완료를 판정하는지"의 추적 단위이고, "어떻게 구현하는지"의 단일 진실원천은 여전히 `IMPL`이다.

### 1.3 스파인 선택 근거 (ADR)

> **결정**: 이 문서는 **시간축(스프린트/주차)을 스파인**으로 하고, 마일스톤은 ID로 참조한다(§4 매트릭스·§5 검증 골·TODO).
>
> **기각된 대안**: 마일스톤 스파인. `IMPLEMENTATION`이 이미 M0~M9를 최상위 구조로 쓰므로, 같은 스파인을 다시 쓰면 작업·산출물·게이트를 재서술하게 되어 중복이 불가피하고, 고유 가치인 **크리티컬 패스와 달력 현실**이 묻힌다.
>
> **결과**: 중복은 교차참조로 축소되고, Phase 0(비코드 구간)과 게이트 조건부 날짜가 타임라인에 강제로 노출된다. 마일스톤 *인덱스*는 §4 매트릭스(1행/M)로, 마일스톤 *검증 골·개발 항목*은 §5(검증 골·체크리스트)로 보존된다.

---

## 2. 계획 전제와 추정 방법론

### 2.1 실행 전제

- **솔로/소규모**: 한 번에 하나의 수직 슬라이스를 끝까지 연결한다. 12개 모듈 동시 착수 금지 (`IMPL §0` 전제 승계).
- **수직 슬라이스 우선**: "음성 접수 → 매칭 → 통근 → 출근 → 지급 → 리포트" 한 줄기를 먼저 관통시키고 각 구간을 깊게 판다.
- **게이트 기반**: 단계는 날짜가 아니라 **게이트 통과**로 열린다 (`ROADMAP §1·§8`). → §8 참조.

### 2.2 Capacity 앵커

| 항목 | 가정값 |
|---|---|
| 개발 인력 | 1명 (솔로) |
| 주당 가용 개발량 | **4 ideal person-day / 주** (관리·학습·리서치·휴식 제외한 순수 개발 환산) |
| 스프린트 길이 | 2주 = **8 ideal person-day / 스프린트** |

> 이 타임라인의 모든 기간은 위 capacity에서 도출된다. 실제 가용량이 달라지면 §2.4 재추정 트리거가 발동한다.

### 2.3 추정 단위와 신뢰도 밴드

- **단위**: **ideal person-day (이상적 작업일) — 달력일(calendar day)과 다르다.** capacity(주 4pd)를 통해서만 달력으로 환산된다.
- **sizing 기준**: 각 마일스톤의 `IMPLEMENTATION` 분량(약 400~500줄 명세/코드)을 규모 입력으로 사용.
- **신뢰도 밴드 → 버퍼 규칙** (밴드와 버퍼는 항상 결합한다):

| 신뢰도 | 의미 | 버퍼 |
|---|---|---|
| High | 표준 기술·기지 패턴 | **+15%** |
| Med | 통합 불확실성 일부 | **+35%** |
| Low | PoC 리스크·외부 정확도 의존 | **+60%** |

### 2.4 재추정 트리거 (발화 조건)

다음 중 하나라도 발생하면 해당 마일스톤 이후 일정을 재추정·재베이스한다 (§8).

1. 실측 소요 > (ideal 추정 × 밴드 버퍼)
2. M3 STT/NLU 사투리·소음 정확도(`ROADMAP §6` 이슈 #5) 목표 미달 → NLU 재작업
3. Phase 0 법무 게이트(이슈 #1/#2) 슬립
4. M5 QR/NFC/GPS 현장 정확도(이슈 #4) 목표 미달 → 신호 조합 재설계
5. FRAGILE 가정(외부 인증 사업자 계약·전자금융 규제·B2G 계약) 반증

---

## 3. 전체 일정 개관 (시간축 타임라인)

> **날짜 표기 규칙 (§8 강제 적용)**: Phase 0 / 첫 게이트 이전 구간만 **절대 오프셋(T0+N주)**을 쓴다. 게이트 다운스트림은 모두 **게이트 오프셋(G{n}+N주)** — 절대 날짜 금지. T0 = 프로젝트 착수일.

```text
[Phase 0: T0 기준, 법무·PoC 게이트]        외부 법무검토(병렬, 무한 슬립 가능)
T0 ─ S0 ─ S1 ─ S2 ─◆G1
        M0 기반 + M3 음성 PoC 서브셋

[Phase 1: G1+ 오프셋, 프로토타입]
G1 ─ S3 ─ S4 ─ S5 ─ S6 ─ S7 ─ S8 ─ S9 ─ S10 ─◆G2
     M1 ── M2 ── M3(본구현) ──────── M4(관통 1차)

[Phase 2: G2+ 오프셋, 거점 CBT]
G2 ─ S11─ S12─ S13─ S14─ S15─ S16─ S17─ S18─ S19─ S20 ─◆G3
     M5 통근/출근 ───── M6 지급 ── M7 신뢰/위험
                                   M8 대시보드 착수 ── M9 예외 착수

[Phase 3: G3+ 오프셋, B2G 유상 PoC]
G3 ─ S20─ S21─ S22
     M8 고도화 · M9 운영화      [외부 병렬] B2G 유상 계약·BM
```

### 3.1 스프린트 배치 요약

| 스프린트 | 시점 | 주요 작업 | Phase |
|---|---|---|---|
| S0 | T0+0~2주 | M0 인프라 부트스트랩 착수 / [외부] 법무 검토 의뢰 | 0 |
| S1 | T0+2~4주 | M0 계속 + M3 STT/NLU PoC 서브셋(정확도 실측) | 0 |
| S2 | T0+4~6주 | M0 완료 + 음성 UX 1차 사용성 + QR/GPS 출근 PoC 측정 | 0 |
| ◆G1 | T0+6주 목표(조건부) | Phase 0 통과 게이트 — `ROADMAP §2.3` | — |
| S3 | G1+0~2주 | M1 인증/프로필 | 1 |
| S4 | G1+2~4주 | M1 마무리 + M2 공고 착수 | 1 |
| S5 | G1+4~6주 | M2 완료 + M3 음성접수 본구현 착수 | 1 |
| S6~S7 | G1+6~10주 | M3 완성(사투리·재확인·접근성) | 1 |
| S8 | G1+10~12주 | M4 매칭 착수 | 1 |
| S9~S10 | G1+12~16주 | M4 완성(점수모델·KPI 계측) = **관통 1차** | 1 |
| ◆G2 | G1+16주 목표(조건부) | Phase 1 통과 게이트 — `ROADMAP §3.4` | — |
| S11~S14 | G2+0~8주 | M5 통근/출근(QR+GPS 우선) | 2 |
| S14~S16 | G2+6~12주 | M6 지급(Mock, 멱등·룰엔진) | 2 |
| S16~S18 | G2+12~16주 | M7 신뢰/위험 | 2 |
| S17~S20 | G2+12~20주 | M8 대시보드 착수(Overview→Program/Risk) | 2 |
| S19~S20 | G2+16~20주 | M9 예외/관측성 착수 | 2 |
| ◆G3 | G2+20주 목표(조건부) | Phase 2 통과 게이트 — `ROADMAP §4.4` | — |
| S20~S22 | G3+0~6주 | M8 고도화(B2G 보고서·정책값) · M9 운영화(PITR·마스킹·룰버전) | 3 |

### 3.2 총량 요약

| 항목 | 값 |
|---|---|
| ideal person-day 합계 (M0~M9) | **137 pd** |
| 버퍼 적용 합계 | **194 pd** |
| 순수 개발 환산 (capacity 4pd/주) | **약 48주 ≈ 11개월** |
| 게이트 대기·외부 일정(법무·계약) | **별도, 비포함** (조건부) |

> 위 11개월은 **게이트가 지연 없이 통과될 때의 순수 개발 시간**이다. Phase 0 법무 의견과 Phase 3 B2G 계약은 외부 의존이며 캘린더에 포함하지 않는다(§8).

---

## 4. 마일스톤 추정·의존·게이트 매트릭스

> 1행/M. 서술 필드는 **교차참조**다. 마일스톤 검증 골·개발 항목은 §5, 구현 명세는 `IMPLEMENTATION`. 기간 단위는 **ideal person-day (≠ 달력일)**.

| M | 마일스톤 | ideal pd | 신뢰도 | 버퍼 적용 pd | 선행 M | 스프린트 | 게이트 참조 | DoD 참조 |
|---|---|---|---|---|---|---|---|---|
| M0 | 프로젝트 기반 | 15 | Med | 20 | — | S0~S2 | `ROADMAP §2.3` (G1) | `IMPL §10` |
| M1 | 인증·프로필·역할 | 10 | High | 12 | M0 | S3~S4 | `ROADMAP §3.4` (G2) | `IMPL §10` |
| M2 | 공고 등록 | 10 | Med | 14 | M1 | S4~S5 | `ROADMAP §3.4` (G2) | `IMPL §10` |
| M3 | AI 음성 접수 | 18 | **Low** | 29 | M1 | S1(PoC)·S5~S7 | `ROADMAP §3.4` (G2) | `IMPL §10` |
| M4 | 자동 매칭 | 14 | Med | 19 | M2,M3 | S8~S10 | `ROADMAP §3.4` (G2) | `IMPL §10` |
| M5 | 통근·출근 자동확인 | 18 | **Low** | 29 | M4 | S11~S14 | `ROADMAP §4.4` (G3) | `IMPL §10` |
| M6 | 자동 지급·복지 | 14 | Med | 19 | M5 | S14~S16 | `ROADMAP §4.4`·`§6` 이슈#2 | `IMPL §10` |
| M7 | 신뢰·위험 룰엔진 | 10 | Med | 14 | M5 | S16~S18 | `ROADMAP §4.4` (G3) | `IMPL §10` |
| M8 | 기관 관제 대시보드 | 16 | Med | 22 | M4,M7 | S17~S20 | `ROADMAP §5` | `IMPL §10` |
| M9 | 예외·관측성 하드닝 | 12 | Med | 16 | M5,M6 | S19~S22 | `ROADMAP §5` | `IMPL §10` |
| | **합계** | **137** | | **194** | | | | |

> M3의 PoC 서브셋(STT/NLU 정확도 실측, ≈7pd)은 Phase 0(S1)으로 당겨 수행하고, 본구현 잔여분은 Phase 1(S5~S7)에서 완성한다.

---

## 5. 마일스톤별 검증 골 & 개발 TODO

> 각 마일스톤에서 **무엇을 개발하고(🔨) 어떻게 완료를 판정하는가(🎯·✅)**의 실행 체크리스트. 구현 상세(코드·DDL·API)는 각 항목의 `IMPL` 마일스톤 참조. DoD는 `IMPL §10` 공통 체크리스트. 🎯 마일스톤 골은 개발 검증 기준이고, ✅ 검증 체크는 완료 판정, 🔨 개발 단계 체크리스트는 진행 추적 단위다.
>
> **체크 기준 (2026-12-06 대조, LOG D26)**: 🔨는 구현 코드가 있으면, ✅는 단위/통합 테스트 단언 또는 `VERIFICATION.md` 기록이 있으면 `- [x]`. 로직은 있어도 런타임에서 호출되지 않거나(라우트·스케줄러 미연결) 일부만 된 항목, staging 시연·KPI 실측은 근거가 생길 때까지 `- [ ]`. 문구 끝 *(D26 정정 — …)*은 실제 구현에 맞춰 고친 항목. 모든 항목이 닫힌 마일스톤에만 `✅ 완료 (날짜)`를 붙인다 — 현재 해당 없음.

### M0 — 프로젝트 기반 · `IMPL M0`

> **현황 (2026-12-06 대조 · LOG D26)**: 🔨 10/12 · ✅ 2/6 — 미완: CI가 PR에서 실행된 기록 없음(원격은 2026-12-14 설정 — LOG D27, main 푸시 CI만 실행됨. 첫 실행 `webapps` 실패 → LOG D28에서 웹앱 workspace만 빌드하도록 수정, 재실행 결과는 LOG D28) · OTel 콘솔 트레이스 미확인 · throttler/요청ID 인터셉터 미검증 · env 분리는 `.env.example` 주석뿐.

**🎯 마일스톤 골 (개발 검증 기준)**: 모노레포 위에서 NestJS 백엔드(12개 도메인 모듈 빈 골격 + 횡단 관심사), PostgreSQL+PostGIS·Redis 도커 인프라, Prisma User 마이그레이션, OpenTelemetry 배선, 3개 웹 클라이언트 골격(시니어·구인자 PWA + 대시보드, BUILD_CONTEXT §2)이 준비되어 GET /v3/health가 DB/Redis 상태와 함께 200을 반환하고, 보호 엔드포인트가 유효 JWT로는 성공·무토큰으로는 401을 반환하며, CI(lint/test/build)가 PR에서 녹색으로 통과하는 상태를 데모로 입증한다.

**✅ 검증 체크 (완료 판정)**
- [x] GET /v3/health 호출 시 200과 함께 DB·Redis 연결 상태가 포함된 JSON이 반환된다(인증 면제)
- [x] 보호된 엔드포인트를 유효 JWT(또는 dev 더미 토큰)로 호출하면 성공하고, 토큰 없이 호출하면 401을 반환한다
- [ ] docker compose up으로 PostgreSQL+PostGIS·Redis가 헬스체크 통과 상태로 기동되고 Prisma 마이그레이션이 User 테이블과 PostGIS extension을 생성한다
- [ ] 12개 도메인 모듈 빈 골격이 AppModule에 등록되어 백엔드가 기동되며, RolesGuard(RBAC)·throttler 레이트리밋·요청ID 부여 로깅 인터셉터가 작동한다
- [ ] OpenTelemetry instrumentation이 main보다 먼저 로드되어 dev에서 콘솔 exporter로 트레이스가 출력되고 staging/prod는 collector로 분기 구성된다
- [ ] senior-web·employer-web(Next.js PWA)와 dashboard(Next.js) 골격이 빌드되고 senior-web의 /v3/health 호출 및 dashboard 보호 레이아웃이 확인되며, GitHub Actions CI(lint/test/build)가 PR에서 녹색으로 통과한다 *(D26 정정 — BUILD_CONTEXT §2: 네이티브 앱 → PWA)*

**🔨 개발 단계 체크리스트**
- [x] 모노레포 구성(npm workspaces): apps/backend·apps/dashboard·apps/senior-web·apps/employer-web *(D26 정정 — BUILD_CONTEXT §3: pnpm·Turborepo 미사용)*
- [x] NestJS 부트스트랩 + 글로벌 파이프(ValidationPipe)·가드·인터셉터·예외필터 등록
- [x] 12개 도메인 모듈 빈 골격 생성 + AppModule 등록(모듈러 모놀리식)
- [x] docker-compose: PostgreSQL+PostGIS·Redis(헬스체크·볼륨·포트 매핑)
- [x] Prisma 도입 + User 모델 첫 마이그레이션(PostGIS extension 활성화)
- [x] API Gateway 횡단 관심사: JwtAuthGuard·RolesGuard(RBAC)·throttler 레이트리밋·요청ID 로깅 인터셉터
- [x] OpenTelemetry 배선(instrumentation.ts, dev 콘솔 / staging·prod collector 분기)
- [x] GET /v3/health 구현(terminus, 인증 면제, DB/Redis 상태 포함)
- [x] 시니어/구인자 웹앱 골격: Next.js App Router PWA 2종(apps/senior-web·apps/employer-web, manifest.webmanifest) + lib/api.ts getHealth()로 GET /v3/health 호출 *(D26 정정 — BUILD_CONTEXT §2: 네이티브 앱 → PWA)*
- [x] Next.js 대시보드 부트스트랩(App Router, 로그인 폼, 보호 레이아웃 골격)
- [ ] CI 구성(GitHub Actions: lint/test/build) + .env dev/staging/prod 분리
- [ ] DoD 체크리스트 충족 확인(데모 산출물 4종 검증)

### M1 — 인증·프로필·역할 · `IMPL M1`

> **현황 (2026-12-06 대조 · LOG D26)**: 🔨 12/14 · ✅ 4/7 — 미완: OTP 저장소가 실 Redis가 아닌 InMemory 클라이언트로 구동 · GET /v3/me Agency 조인·PUT employer-profile readback 미검증 · 클라이언트 403 데모 기록 없음.

**🎯 마일스톤 골 (개발 검증 기준)**: 3개 역할(senior/employer/agency_admin) 계정이 휴대폰 OTP 인증으로 생성되어 JWT(access+refresh)를 발급받고, 역할별 RBAC 가드로 접근이 분리된 상태에서 시니어 프로필·구인자 사업자 정보·지급 계좌(토큰 참조)가 저장되는 신원·권한 기반 한 줄기 흐름(OTP→Verify→JWT→로그인→프로필 저장→권한 분리 403)이 데모로 관통되고 인증·프로필 변경이 감사 이벤트로 기록되면 M1은 개발 완료·검증됨으로 인정된다.

**✅ 검증 체크 (완료 판정)**
- [x] 3개 역할(senior/employer/agency_admin) 각각에 대해 POST /v3/auth/otp 발송 → POST /v3/auth/verify 검증 → JWT(access+refresh) 발급 → 로그인까지 엔드투엔드 데모가 성공한다
- [x] 무토큰 또는 만료 토큰으로 보호 엔드포인트 호출 시 401, 시니어 토큰으로 기관 전용 엔드포인트 호출 시 403이 반환된다(권한 분리 데모)
- [ ] OTP 검증 실패가 5회 누적되면 잠금되고, Redis OTP 키는 평문 코드를 저장하지 않고 해시만 보관하며 TTL 180초가 적용됨을 확인한다
- [ ] PUT /v3/me/senior-profile 첫 저장 완료 시 User.auth_status가 active로 전이되고, GET /v3/me가 역할에 맞는 프로필(SeniorProfile|EmployerProfile|Agency) 조인 결과를 반환한다
- [ ] PUT /v3/me/employer-profile(businessName 필수)로 구인자 프로필 upsert 성공 시 200 반환, pending employer는 auth_status가 verified로 전이되고 GET /v3/me readback에 EmployerProfile이 포함된다
- [x] PUT /v3/me/payout-account 호출 시 계좌 원문은 저장되지 않고 토큰 참조(payout_account_ref)만 저장됨을 DB로 확인한다
- [x] 가입(verify 성공)·프로필 변경·지급 계좌 등록이 PII 마스킹/해시된 AuditEvent로 기록되고, 권한 분리·토큰 만료·OTP 재시도 단위/통합 테스트가 통과한다

**🔨 개발 단계 체크리스트**
- [x] 마이그레이션: User→SeniorProfile/EmployerProfile/Agency 4개 테이블 생성 (role enum, phone UNIQUE)
- [ ] OtpSender 포트 + MockOtpSender 구현, Redis OTP 저장소 구성 (코드 해시·TTL 180s·재시도/재발송 카운터)
- [x] POST /v3/auth/otp 구현 (번호 정규화·번호당 레이트리밋·OTP 생성/해시/저장·발송·requestId 반환)
- [x] POST /v3/auth/verify 구현 (코드 검증·5회 실패 잠금·User 조회/생성·신규는 pending_profile·JWT access+refresh 발급)
- [x] JWT 모듈 + JwtStrategy 구성 (access 15분·refresh 14일 회전, req.user 주입)
- [x] @Roles 데코레이터 + RolesGuard 구현 (4역할, system은 내부 서비스 토큰 외부 발급 불가)
- [x] GET /v3/me 구현 (역할별 User+프로필 조인 응답)
- [x] PUT /v3/me/senior-profile 구현 (선호시간·회피작업·통근·접근성·글꼴배율·TTS, 첫 저장 시 auth_status=active)
- [x] PUT /v3/me/employer-profile 구현 (update-employer-profile.dto.ts: businessName 필수·businessRegNo·bizType·defaultSiteLat/Lng·payoutMethod, ProfileService.upsertEmployerProfile, pending→verified 전이, 감사 이벤트 me.employer_profile.updated)
- [x] employer-web api.ts에 UpdateEmployerProfileInput·UpdateEmployerProfileResponse·updateEmployerProfile 함수 추가 (PUT /me/employer-profile, auth: true)
- [x] PUT /v3/me/payout-account 구현 (계좌 원문 토큰화 포트 전달·토큰 참조만 저장, Mock 토큰 발급)
- [x] AuditEvent 기록 (가입·프로필 변경·지급 계좌 등록, payload PII 마스킹/해시)
- [x] 단위/통합 테스트 (권한 분리·토큰 만료·OTP 재시도)
- [ ] 클라이언트: 시니어/구인자 앱 본인인증·프로필(사업자 정보·작업지 핀) 화면 + 권한 분리(403) 데모

### M2 — 공고 등록 · `IMPL M2`

> **현황 (2026-12-06 대조 · LOG D26)**: 🔨 12/13 · ✅ 3/6 — 미완: 1분 등록 계측 없음 · DTO 필수값 누락 백엔드 테스트 없음 · `/mine` 라우트 순서 테스트 없음 · GET 응답 좌표 일치 단언 없음.

**🎯 마일스톤 골 (개발 검증 기준)**: 구인자가 아이콘 기반 폼으로 1분 이내에 공고를 등록하면 작업유형·강도·자세·짐무게·픽업·작업/집결 좌표가 구조화되어 status=open으로 저장되고, POST /v3/jobs → GET /v3/jobs/{id} → POST /v3/jobs/{id}/close 흐름이 데모로 관통되며 등록된 open 공고가 M4 매칭 엔진의 입력으로 제공됨이 검증된다.

**✅ 검증 체크 (완료 판정)**
- [ ] 구인자 앱에서 아이콘 그리드→날짜→인원/일당→픽업→위치 핀 흐름으로 공고 1건 등록 완료 시간이 1분 이내로 계측된다(데모 영상/타이머 증빙)
- [ ] POST /v3/jobs 호출 결과 DB에 status=open 공고가 생성되고 site_geog·pickup_geog가 geography(Point,4326)로 저장되며 GET /v3/jobs/{id}로 동일 데이터(좌표 포함)가 조회된다
- [ ] 필수값 누락·좌표 무효 입력 시 DTO 검증이 거부(4xx)하고, 작성자 EmployerProfile 소유가 일치하지 않으면 등록이 거부된다
- [x] POST /v3/jobs/{id}/close 호출 시 상태 머신 가드(open→matching→filled→done, 임의 시점 cancelled)가 적용되고, 이미 종료된 공고에 대한 재호출이 멱등 처리된다
- [x] GET /v3/jobs/{id} 응답이 역할별 가시성(소유 구인자/기관/시스템)에 따라 노출/차단되는 것이 테스트로 확인된다
- [x] 공고 등록 시 AuditEvent가 기록되고 work_type·intensity·posture·load_weight·accessibility_tags 구조화 값과 recurrence_rule 컬럼(NULL 허용)이 스키마에 반영되어 복제 등록 헬퍼가 동작한다

**🔨 개발 단계 체크리스트**
- [x] 마이그레이션: B2GProgram→Job 순서, 좌표 geography(Point,4326) + GiST 인덱스 (PostGIS extension 보장)
- [x] enum/태그 구조 확정: work_type·intensity·posture·load_weight·accessibility_tags (DB enum + JSONB 혼합)
- [x] JobModule 골격(controller/service/dto/entity/provider) + MapProvider 포트 + StubMapProvider(좌표 직접 입력/검증) 주입
- [x] POST /v3/jobs 구현: DTO 검증 → EmployerProfile 소유 확인 → 좌표 유효성(MapProvider) → status=open 생성 → AuditEvent 기록
- [x] GET /v3/jobs/mine 구현: JobService.listMine(actor), employer=본인 공고만, workDate desc→createdAt desc, application groupBy 집계(N+1 금지) — @Get('mine')을 @Get(':id') 보다 앞에 선언
- [x] GET /v3/jobs/{id} 구현: 단건 조회 + 역할별 가시성(소유 구인자/기관/시스템)
- [x] POST /v3/jobs/{id}/close 구현: 상태 머신 전이 + 종료/완료 공고 멱등 처리
- [x] 상태 머신 가드: open→matching→filled→done, 임의 시점 cancelled 허용 규칙을 service 레이어에 강제
- [x] recurrence_rule 컬럼 선반영(NULL 허용) + 복제 등록 헬퍼 (실제 재등록 스케줄러는 후순위)
- [x] 구인자 앱 폼 UI: 아이콘 그리드→날짜 피커→인원/일당 스텝퍼→픽업 토글→위치 핀 (단계 최소화로 1분 등록)
- [x] 구인자 앱 내 공고 목록(GET /v3/jobs/mine) + 오늘 할 일 홈 요약 화면 — 하단 탭바 리디자인 목표와 연동
- [x] employer-web api.ts: listMyJobs(), JobSummary 인터페이스 추가
- [ ] 테스트: 필수값 검증·좌표 유효성·상태 전이·1분 등록 UX 계측·/mine 라우트 순서(mine이 :id보다 앞) 확인

### M3 — AI 음성 접수 · `IMPL M3`

> **현황 (2026-12-06 대조 · LOG D26)**: 🔨 10/13 · ✅ 2/6 — 미완: staging 시연·슬롯 정확도 실측(Phase 0 PoC #5) 없음(로컬 데모 발화는 5슬롯 중 4개만 채움) · 품질개선 동의 시 제한 저장 경로는 플래그뿐 · TTS/햅틱/스크린리더 관찰 기록 없음.

**🎯 마일스톤 골 (개발 검증 기준)**: 시니어가 화면 중앙 대형 마이크 버튼으로 말한 발화(예: "내일 오전 가까운 사과 작업 찾아줘")가 STT 텍스트 → `POST /v3/voice/intents` → 시간·작업·거리·작업강도·지급선호 슬롯 JSON으로 자동 구조화되고, confidence가 임계값 미만이면 큰 글씨 선택지 재확인 UI로 확정 슬롯을 반환하며, 음성 원본은 기본 비저장(`raw_text`만) 원칙이 지켜지는 흐름이 staging에서 외부 도움 없이 끝까지 시연·계측되어 개발 완료 및 검증됨으로 인정된다.

**✅ 검증 체크 (완료 판정)**
- [ ] staging에서 데모 발화 '내일 오전 가까운 사과 작업 찾아줘'를 음성 입력하면 `POST /v3/voice/intents`가 시간·작업·거리·작업강도·지급선호 5개 슬롯이 채워진 구조화 JSON과 confidence 값을 반환한다(응답 본문 증빙).
- [x] confidence가 임계값 미만인 모호 발화 픽스처에서 재확인 페이로드(큰 글씨 선택지)가 반환되고, 사용자가 선택 시 확정 슬롯이 반환되는 분기가 동작함을 관찰·기록한다.
- [ ] 음성 원본 비저장 검증: 기본 경로로 접수한 `VoiceIntent` 레코드에 `raw_text`만 존재하고 원본 오디오가 저장되지 않으며, 품질개선 동의 레코드가 있을 때만 제한 저장 경로가 활성화됨을 DB로 확인한다.
- [ ] 단위 테스트(사투리·저속·잡음·재확인) 및 슬롯 추출 정확도 픽스처가 통과하고, Phase 0 PoC(이슈 #5) 서브셋 기준 슬롯 추출 정확도 실측치가 산출된다.
- [ ] 시니어 웹앱에서 대형 마이크 버튼(≥200px)·Web Speech API STT(미지원 시 텍스트 폴백)·큰 글씨 확인·speechSynthesis TTS 안내·navigator.vibrate 햅틱이 동작하고, 접근성(고대비·200% 글꼴(rem 배율)·ARIA 라벨/live region·큰 터치영역 ≥44px)이 충족됨을 관찰한다. *(D26 정정 — BUILD_CONTEXT §2: 네이티브 앱 → PWA)*
- [x] STT/NLU가 Port 인터페이스(`SttProvider`/`TtsProvider`/`NluProvider`)로 분리되고 `RuleBasedNluProvider`가 1차 구현으로 동작하여, 슬롯 스키마·재확인 계약 변경 없이 Provider 교체가 가능한 구조임을 코드로 확인한다(시니어 단독 신청 완료율 ≥80% KPI 검증의 입력단).

**🔨 개발 단계 체크리스트**
- [x] 마이그레이션: `VoiceIntent`(JSONB 슬롯 1개, PostGIS 불필요)
- [x] `voice` 모듈 골격 + `ExtractedSlots` JSON 타입(TRD §8.1 슬롯: 날짜/시간·작업·거리·강도·지급선호)
- [x] `NluProvider` 포트 + `RuleBasedNluProvider`(사전 + 정규식)
- [x] `normalizeDialect` 사투리 정규화 사전·함수
- [x] `classifyIntent` + `extractSlots` + `computeConfidence`(`parseVoice` 구현)
- [x] `POST /v3/voice/intents`(텍스트→의도/슬롯/신뢰도, `confidence<threshold` 시 재확인 페이로드)
- [x] confidence 임계 분기 + 큰 글씨 선택지 재확인 서버/클라 계약
- [x] `SttProvider`/`TtsProvider` 포트(온디바이스 우선·Cloud 폴백 격리)
- [ ] 음성 원본 비저장(`raw_text`만), 품질개선 동의 시에만 제한 저장 경로
- [x] 시니어 웹앱: 중앙 대형 마이크 버튼·Web Speech API STT(미지원 시 텍스트 폴백)·큰 글씨 확인·speechSynthesis TTS 안내·navigator.vibrate 햅틱 *(D26 정정 — BUILD_CONTEXT §2: 네이티브 앱 → PWA)*
- [x] 접근성: 고대비(data-contrast)·200% 글꼴(rem 배율)·ARIA 라벨/live region(스크린리더)·큰 터치영역(≥44px, 마이크 ≥200px) *(D26 정정 — BUILD_CONTEXT §2: 네이티브 앱 → PWA)*
- [ ] 단위 테스트: 사투리/저속/잡음/재확인 + 슬롯 추출 정확도 픽스처
- [ ] (Phase 0 S1: STT/NLU PoC 서브셋으로 정확도 선실측 — 이슈 #5)

### M4 — 자동 매칭 · `IMPL M4`

> **현황 (2026-12-06 대조 · LOG D26)**: 🔨 19/22 · ✅ 0/6 — 미완: confirm 시 룰 재검증(422) 미구현 · 정원 동시성 Job 행 잠금(`FOR UPDATE`)이 주석뿐이라 동시 확정 시 초과 가능 · 2분 제시·전환율 KPI 실측 없음 · 구인자 정원 충족 알림은 화면 폴링.

**🎯 마일스톤 골 (개발 검증 기준)**: staging에서 "음성/명시 조건 입력 → 하드 필터 → 6종 점수화 → 상위 1~3개 후보 노출 → 시니어 원터치 신청 → 정원 충족 시 자동 확정 → 구인자 확정 인원 반영 + application.confirmed 이벤트 발행"이 한 줄기로 관통하고, 신청→후보 제시 2분 이내·단독 신청 완료율·추천→확정 전환율 KPI 계측점이 작동하면 M4는 개발 완료+검증됨으로 인정한다.

**✅ 검증 체크 (완료 판정)**
- [ ] staging 데모: '내일 오전 가까운 사과 작업 찾아줘' 입력 시 하드 필터(시간 충돌·ST_DWithin 거리·작업 회피·복지 차단·신뢰 제한) 통과 후보가 점수 내림차순으로 상위 1~3개만 노출되고, 동점 시 distance→trust→job_id 타이브레이크가 적용됨을 관찰
- [ ] POST /v3/match/auto-search 응답 후보가 MatchRecommendation(status=shown)으로 영속화되고 노출 시각이 기록되어, 신청→후보 제시 지연이 2분 이내로 계측됨을 로그/지표로 확인
- [ ] 원터치 신청(POST /v3/jobs/{id}/apply) 시 Application(status=applied)·MatchRecommendation(status=accepted)·AuditEvent(신청)이 생성되고, confirm 시 정원·중복·룰 재검증을 거쳐 applied→confirmed 전환됨을 확인
- [ ] 정원(headcount) 충족 시 Job.status=filled 전환과 application.confirmed 및 확정 알림 이벤트가 발행되어 구인자 앱 GET /v3/jobs/{id}/recommendations의 확정 인원 현황에 반영됨을 확인
- [ ] TrustPort/WelfarePort 스텁이 DI로 주입된 상태에서 하드 필터·점수 모델이 정상 동작하고, 단독 신청 완료율 및 추천→확정 전환율 KPI 계측점이 이벤트를 수집함을 확인
- [ ] 단위/통합 테스트가 룰 경계값·6종 점수·Application 상태 전이·정원 동시성(중복 확정 방지)을 커버하며 통과함을 확인

**🔨 개발 단계 체크리스트**
- [x] 마이그레이션: MatchRecommendation→Application 테이블 + MatchModule 골격(복합 인덱스 포함, M2 GiST 인덱스 재사용)
- [x] 포트 정의 및 스텁 주입: TrustPort/WelfarePort/MobilityEstimatePort/NotificationPort/EventBusPort 인터페이스 + StubTrust/StubWelfare DI
- [x] 하드 필터 파이프라인: 시간 충돌·거리/통근 불가·작업 회피·복지 차단·신뢰 제한(ST_DWithin)
- [x] 점수 모델 6종 산출식 + 가중합(distance/work_fit/mobility/schedule/trust/welfare, TRD §8.2)
- [x] 후보 상위 1~3개 컷 + 타이브레이크(distance→trust→job_id)
- [x] POST /v3/match/auto-search: MatchRecommendation(shown) 영속 + 노출시각 기록(KPI 후보 제시 시간)
- [x] POST /v3/jobs/{id}/apply: Application(applied)·rec=accepted·Audit 기록
- [ ] POST /v3/applications/{id}/confirm: 정원·중복·룰 재검증 → applied→confirmed → application.confirmed 이벤트 발행
- [x] GET /v3/jobs/{id}/recommendations: 구인자 후보·확정 인원 현황 조회
- [x] GET /v3/jobs/{id}/workers 구현: match.controller.ts 추가, assertVisible 패턴 재사용, Application LEFT JOIN WorkCompletionProof+User, PII 마스킹(maskKoreanName), confirmed/completed/no_show 필터, confirmedAt asc 정렬
- [x] JobWorker DTO 추가(applicationId/seniorMaskedName/applicationStatus/proofStatus/verificationScore/confirmedAt, `match/dto/job-workers.dto.ts`) + WorkersService 신규 *(D26 정정 — 실제 이름)*
- [x] 정원 충족 시 Job.status=filled 전환 + 확정 알림 이벤트
- [x] 시니어 앱: 큰 카드 추천 UI + 원터치 신청 + TTS/햅틱 피드백
- [ ] 구인자 앱: 추천·확정 인원 화면 + 정원 충족 알림 수신
- [x] 구인자 앱 오늘 근무자 목록(GET /v3/jobs/{id}/workers) + 드릴다운 내비게이션 — 하단 탭바 리디자인 목표와 연동
- [x] employer-web api.ts: getJobWorkers(), JobWorker 인터페이스 추가
- [x] KPI 계측점 심기: 단독 신청 완료율·추천→확정 전환율·신청→후보 제시 2분
- [ ] 단위/통합 테스트: 룰 경계값·점수·상태 전이·동시성·/workers PII 마스킹·타인 공고 403
- [x] `GET /v3/me/applications` — `schedule.controller.ts` 신규(MatchModule 등록), `ScheduleService.listMine()`: application.findMany(본인·applied/confirmed) → job.findMany 1회 배치 → ScheduleItem[] 매핑, workDate asc/startTime asc 정렬, N+1 금지 (`IMPL M4 §12`) *(D26 정정 — 실제 메서드명)*
- [x] `POST /v3/applications/{id}/cancel` — `application.controller.ts` 라우트 추가, `ApplicationService.cancel()`: 404/403/noop(멱등)/illegal(409)/ok(status=cancelled, cancelReason=senior_cancel, closedAt, AuditEvent) (`IMPL M4 §12`)
- [x] senior-web `api.ts`: `ScheduleItem` 인터페이스, `listMySchedule()`, `cancelApplication()` 추가(기존 타입 재사용)
- [x] 단위 테스트: cancel 4케이스(applied→cancelled, confirmed→cancelled, noop 멱등, no_show/completed→409) + 본인 아님 403 + /me/applications 본인 필터·정렬·N+1 방지

### M5 — 통근·출근 자동확인 · `IMPL M5`

> **현황 (2026-12-06 대조 · LOG D26)**: 🔨 11/14 · ✅ 2/6 — 미완: 도착 판정(`recordArrival`)·미탑승 감지(`onBoardingTimeout`)를 부르는 라우트/스케줄러 없음 · 픽업 N분 전·출퇴근 알림 없음 · 실 DB 관통 흐름에 arrived 단계 없음 · verified→지급 트리거가 Stub(M6 미연결).

**🎯 마일스톤 골 (개발 검증 기준)**: M4에서 confirmed된 Application에 대해 "QR 탑승 → 지오펜스 도착 → 출근 → 구인자 전자확인"이 전자 이벤트로 자동 기록되고, 다중 신호 결합 출근 검증 점수(§8.4)로 WorkCompletionProof가 verified/pending_auto_retry/rejected로 자동 판정되어 후속 Port(Trust/Payout/RiskSignal/대체탐색, 스텁)가 발행되며, QR 누락 경계 케이스(지오펜스+시간대+구인자확인 → pending_auto_retry, IMPL M5 §10 T3)가 판정되는 전 구간 데모가 재현 가능하고, 탑승 자동 확인률 ≥90%·출근 확인률 ≥95% 목표 계측 경로가 입증되면 M5는 개발 완료·검증됨으로 인정된다.

**✅ 검증 체크 (완료 판정)**
- [ ] 정상 시나리오 통합 테스트: confirmed Application → MobilityPlan(planned) 자동 생성 → 유효 JWS 토큰으로 POST /v3/boarding-events 성공(status=boarding) → ST_DWithin 지오펜스 진입으로 status=arrived → check_in/check_out 출근 이벤트 → 구인자 completion-confirm → WorkCompletionProof.status=verified 가 단일 흐름에서 생성되는 로그/증빙 확인
- [ ] WorkCompletionProof.verified 발생 시 Trust 갱신 Port와 Payout 트리거 Port(스텁) 호출이 로그로 관찰되고, 무토큰/만료·변조 토큰·application_id/mobility_plan_id 불일치 boarding 요청은 거부(검증 실패)됨을 확인
- [x] 경계 케이스: QR 누락 시 지오펜스 내부+시간대+구인자확인 조합은 점수 0.65로 WorkCompletionProof.status=pending_auto_retry로 분기되어 재평가 큐에 등록되고, 지오펜스 경계(0.5)+시간대만이면 0.325로 rejected_or_no_show가 됨을 확인 *(D26 정정 — IMPL M5 §10 T3/T4 기준)*
- [ ] 미탑승·지연 시나리오: 픽업 시간+버퍼 초과까지 BoardingEvent 미발생 시 RiskSignal(type=mobility) 발행 + Match 대체 후보 탐색 Port(스텁) 호출이 트리거됨을 확인
- [x] 출근 검증 점수의 신호 가중치가 코드 상수가 아닌 주입 가능한 설정으로 분리되어 있고, §8.4 점수 함수가 임계값별로 verified/pending_auto_retry/rejected_or_no_show 3분기를 결정함을 단위 테스트로 확인
- [ ] 탑승 자동 확인률(≥90%)·출근 확인률(≥95%) KPI를 산출할 수 있도록 BoardingEvent/AttendanceEvent가 계측 가능한 형태로 기록되고, 픽업/탑승/도착/출퇴근/미탑승 알림이 Notification Port로 발송됨을 확인

**🔨 개발 단계 체크리스트**
- [x] 마이그레이션: MobilityPlan→BoardingEvent→AttendanceEvent→WorkCompletionProof (geography+GiST 인덱스)
- [x] MobilityPlan 생성 훅: application.confirmed 도메인 이벤트 구독 → status=planned 생성
- [x] 탑승 JWS 토큰 발급(GET .../mobility-plan 응답 동봉) + 시니어 앱 QR 렌더
- [x] POST /v3/boarding-events: 토큰 서명·만료·application_id·mobility_plan_id 일치 검증 → status=boarding
- [ ] 도착 지오펜스 판정(ST_DWithin) → status=arrived 전환 및 도착 신호 기록
- [x] POST /v3/attendance-events: check_in/check_out 기록(method qr|nfc|gps|employer_confirm) + 시간대(time_window) 검증 신호 산출
- [x] POST /v3/applications/{id}/completion-confirm: 구인자 RBAC 전자확인 → AttendanceEvent(method=employer_confirm)
- [x] 출근 검증 점수 계산(§8.4, 가중치는 주입 설정) → WorkCompletionProof.status 임계값 분기
- [x] 후속 발행: verified→Trust 갱신/Payout 트리거 Port(스텁), pending_auto_retry→재평가 큐, rejected_or_no_show→RiskSignal Port
- [ ] 미탑승·지연→RiskSignal(type=mobility) 발행 + Match 대체 후보 탐색 Port(스텁) 호출
- [ ] 알림: 픽업 N분 전·탑승 확인·도착·출퇴근·미탑승 경고를 Notification Port로 발송
- [x] 웹앱(PWA) 화면: senior-web /commute(픽업 카드·탑승 QR·준비물·귀가 안내·GPS 출근) + employer-web 근무 완료 전자확인(CompletionConfirm) *(D26 정정 — BUILD_CONTEXT §2: 네이티브 앱 → PWA)*
- [x] 테스트: 신호 조합·지오펜스 오차·QR 누락·시간대 경계 단위·통합 테스트
- [x] (NFC/BLE는 Phase 0 PoC(이슈 #4) 통과 후 추가, 본 마일스톤은 QR+GPS 우선)

### M6 — 자동 지급·복지 · `IMPL M6`

> **현황 (2026-12-06 대조 · LOG D26)**: 🔨 14/14 · ✅ 3/7 — 미완: preview 엔드포인트·지수 백오프·auto-request/wallet RBAC 테스트 없음 · 지갑/지급 화면 검증 기록 없음 · M5 Stub 때문에 verified→지급 요청이 자동으로 이어지지 않음.

**🎯 마일스톤 골 (개발 검증 기준)**: 근무 완료 검증(WorkCompletionProof.verified)이 멱등 지급 요청을 트리거하여, 연도별 WelfareRule 룰 테이블 근거로 세전→세금→지원금→구인자부담→실지급액을 계산·원장 기록하고, preview/auto-request/wallet/welfare-state 4종 API와 시니어/구인자 앱이 동작하며, 동일 멱등키 중복 차단·강제 실패 시 재시도 큐(BullMQ 의미를 모사한 PayoutQueuePort) 후 held 전이·복지 위험을 "자격 판정 아님" 안내로 노출하는 것이 데모로 관통 검증되면 M6는 개발 완료로 인정된다.

**✅ 검증 체크 (완료 판정)**
- [ ] GET /v3/payouts/preview 호출 시 동일 입력·동일 rule_version에 대해 세전/세금/지원금/구인자부담/실지급액이 룰 테이블 기반으로 결정적으로 계산되어 반환되고, 코드 내 세율·금액 하드코딩이 없음을 확인(룰 버전별 고정 테스트 통과)
- [x] POST /v3/payouts/auto-request를 동일 idempotency_key(application_id:completion_proof_id)로 2회 호출 시 두 번째 요청은 신규 Payout을 생성하지 않고 기존 레코드를 반환(UNIQUE 충돌 차단)함을 확인
- [ ] MockPayoutGateway에 강제 실패를 주입하면 payout-request 큐가 지수 백오프로 재시도하고, 최대 시도 초과 시 Payout이 held 상태로 전이하며 알림이 발생함을 관찰
- [x] PayoutStateMachine이 TRD §8.5 허용 전이만 수행하고 불법 전이 시 예외를 던짐을 테스트로 확인
- [x] GET /v3/compliance/welfare-state가 누적 소득·룰 임계값 기반 위험 등급(safe/caution/warn/near_limit)과 '자격 판정 아님' 고지 및 적용 rule_version을 함께 반환함을 확인 *(D26 정정 — 실제 경로 /v3/compliance, IMPL M6 §3.4)*
- [ ] 지급 요청·성공·실패·보류·복지 위험 알림이 각각 payload_hash와 함께 AuditEvent에 기록되고, 시니어 앱(지급 예정/완료·누적 소득·복지 위험 설명)과 구인자 앱(구인자 부담액) 화면에 정확히 표시됨을 확인
- [ ] 무토큰/권한 외 호출 시 4종 엔드포인트가 RBAC 가드에 의해 거부(401/403)됨을 확인

**🔨 개발 단계 체크리스트**
- [x] 마이그레이션: WelfareRule→WageRecord→Payout 순서 생성, Payout.idempotency_key UNIQUE 제약 (DDL 명세는 IMPL M6 §2 참조)
- [x] WelfareRule 연도별·rule_key별 룰 시드(원천세·지원비율·구인자부담·복지소득 위험임계값 분리), 코드 하드코딩 금지
- [x] WelfareRuleRepository.resolve(year, rule_key) 룰 로더 구현 + 연도 룰 부재 시 폴백 정책(직전 연도 + warn 로그)
- [x] PayoutCalculator 순수 함수 구현 (gross→taxable→tax→support→employer→net, 외부 의존 없음)
- [x] PayoutStateMachine 구현 (TRD §8.5 허용 전이만, 불법 전이 예외)
- [x] 멱등 처리: idempotency_key = application_id:completion_proof_id, UNIQUE 충돌 시 기존 Payout 반환(신규 생성 금지)
- [x] PayoutGateway 포트 + MockPayoutGateway 구현(성공/실패/지연 시드 가능), 실연동은 인터페이스 뒤에 격리
- [x] 재시도 큐: PayoutQueuePort 'payout-request' + InMemoryPayoutQueueAdapter(BullMQ attempts/지수 백오프 의미 모사, 실 BullMQ는 어댑터 교체로 대응), 최대 시도 초과 시 held 전이 + 알림 *(D26 정정 — BullMQ 미도입)*
- [x] WelfarePort 위험 등급 산출(safe/caution/warn/near_limit) + '자격 판정 아님' 고지·적용 rule_version 동봉
- [x] 엔드포인트 4종 구현: preview / auto-request / wallet / welfare-state + RBAC 가드 (API 명세는 IMPL M6 §3 참조)
- [x] Audit: 지급 요청·성공·실패·보류·복지 위험 알림을 payload_hash와 함께 AuditEvent에 기록
- [x] 클라이언트(PWA): senior-web /wallet(지급 예정/완료·누적 소득·복지 위험 쉬운 설명) + employer-web 지급 탭(PayoutSummary: 지급 예정·구인자 부담액) *(D26 정정 — BUILD_CONTEXT §2: 네이티브 앱 → PWA)*
- [x] 테스트: 세금 계산 룰 버전별 고정·지급 실패·재시도·멱등성 (시나리오는 IMPL M6 §9 참조)
- [x] 실 PG/은행 연동은 전자금융 규제(이슈 #2) 통과 전까지 Mock 유지

### M7 — 신뢰·위험 룰엔진 · `IMPL M7`

> **현황 (2026-12-06 대조 · LOG D26)**: 🔨 6/9 · ✅ 2/6 — 미완: `attendance.no_show` 등 이벤트 미발행·Application을 no_show로 바꾸는 코드 없음 → 신뢰 점수 자동 갱신·노쇼율 집계 안 됨 · 공고 한정 block 신호가 전면 차단으로 적용되는 버그(`risk-signal.repository.ts` `hasActiveBlock`) · 안전/가족 알림·D-1/D-0 알림·대체 탐색이 런타임 미연결.

**🎯 마일스톤 골 (개발 검증 기준)**: M4에서 스텁이던 TrustPort/WelfarePort가 실구현으로 교체되어, 근무완료·노쇼·취소·탑승·상호평가 이벤트가 TrustScore를 자동 갱신하고 위험 신호의 auto_action(하드필터 block·점수 반영·알림)이 매칭·노쇼 예방·안전 알림에 실제 작동함을, IMPL M7의 데모 4종(노쇼→신뢰 하향→차기 추천 순위 하락, 통근 미달 후보 확정 전 하드필터 차단, 고위험 작업 경고/제한+가족 알림, severity=block 후보 제외)으로 재현하고 무단 노쇼율 KPI(≤3%, ROADMAP §7) 측정 경로가 계측됨을 입증하면 "개발 완료+검증됨"으로 인정한다.

**✅ 검증 체크 (완료 판정)**
- [ ] 노쇼 이벤트(attendance.no_show) 1건 발생 시 해당 시니어 TrustScore가 자동 하향되고, 동일 시니어의 차기 MatchRecommendation 순위가 직전 대비 하락함이 데모로 재현된다
- [ ] 통근 점수 미달 후보가 확정(확정 처리) 전 하드필터로 차단되어 후보 목록에서 제외됨이 관찰된다
- [x] severity=block 위험 신호가 부여된 후보가 매칭 추천에서 제외되고, 점수형 신호(trust_score/welfare_safety_score)는 순위에만 반영됨이 구분되어 검증된다
- [ ] 고위험 작업에 대해 경고/제한 룰이 발동하고 가족 선택 알림(출발·도착·귀가) 이벤트가 발행되어 Notification으로 전달됨이 확인된다
- [x] 신뢰 점수 산출식이 PRD §11.2 5개 요소(완료횟수·출근확인률·취소패턴·통근성공률·상호평가) 가중합으로 동작하고, 점수 경계·차단·알림 발생을 다루는 단위/통합 테스트가 통과한다
- [ ] TrustScore 갱신·위험 신호 생성·auto_action 집행이 AuditEvent로 기록되고, 무단 노쇼율(≤3%) 측정에 필요한 노쇼/완료 카운터가 계측 가능하게 노출된다

**🔨 개발 단계 체크리스트**
- [x] 마이그레이션: TrustScore→RiskSignal 테이블(이 마일스톤 소유 2종) 추가 + TrustModule(TrustService/RiskService/RiskActionService) 골격 신설
- [x] 신뢰 점수 산출식 구현: 완료횟수·출근확인률·취소패턴·통근성공률·상호평가 가중합(PRD §11.2)
- [ ] 이벤트 구독으로 TrustScore 증분 갱신: work.completed / attendance.no_show / application.cancelled / mobility.boarding.result / review.submitted
- [x] 위험 신호 생성 규칙 → severity/auto_action 매핑 테이블 구현(welfare/mobility/attendance/payout/safety)
- [x] TrustPort/WelfarePort 실구현 교체 후 M4 MatchModule에 주입: 하드필터(block) + 점수(trust_score/welfare_safety_score) 반영
- [ ] 노쇼 예방: 확정 전 통근 점수 반영(M4 연동)·D-1/D-0 알림 스케줄(BullMQ)·미탑승 감지 시 대체 후보 탐색 트리거(M5 연동)
- [ ] 안전: 고위험 작업 경고/제한 룰 + 가족 선택 알림(출발·도착·귀가) 이벤트 발행
- [x] 위험 신호 조회 API 1종 + 신뢰 상태 조회 read 모델 제공(대시보드 /v3/dashboard/risk-signals는 M8 소유)
- [x] 단위/통합 테스트(점수 경계·차단·알림 발생) 작성 + AuditEvent 기록 연결

### M8 — 기관 관제 대시보드 · `IMPL M8`

> **현황 (2026-12-06 대조 · LOG D26)**: 🔨 7/10 · ✅ 0/6 — 미완: 롤업 스케줄러가 실제 타이머 없이 로그만 남김 · 캐시 무효화 구독 이벤트명 불일치(`payout.paid` 구독 vs `payout.succeeded` 발행) · Redis 캐시 어댑터 미사용 · 지표 정합성 테스트는 가짜 소스 기준 · 보고서 자동 생성·생성률 측정 없음.

**🎯 마일스톤 골 (개발 검증 기준)**: agency_admin 권한·기관 스코프로 보호되는 대시보드 5종 엔드포인트와 화면 6종(Overview/Program/Map/Risk/Automation/Reports)이 동작하고, MetricCalculator가 산출한 핵심 지표 10종·예산 집행률 수치가 원천 테이블 직접 집계와 일치하며, 월간/분기 보고서가 CSV/PDF로 자동 생성(생성률 ≥95%)되어 Object Storage 서명 URL로 다운로드되는 것이 검증되면 M8은 개발 완료+검증됨으로 인정된다.

**✅ 검증 체크 (완료 판정)**
- [ ] MetricCalculator가 산출한 핵심 지표 10종 및 예산 집행률(지원금/구인자부담 분리) 값이 동일 기간·동일 스코프 원천 테이블(Application·MatchRecommendation·AttendanceEvent·WageRecord·Payout 등) 직접 쿼리 결과와 정확히 일치함을 정합성 테스트로 증빙
- [ ] 무토큰 또는 비-agency_admin 역할의 대시보드 엔드포인트 호출 시 401/403을 반환하고, 인증된 기관은 자기 agency_id 데이터만 조회되어 타 기관 데이터가 응답에 노출되지 않음(기관 스코프 격리 테스트 통과)
- [ ] 엔드포인트 5종(dashboard/overview·dashboard/programs/{id}·dashboard/risk-signals·reports/monthly·reports/export)이 정상 응답하고 Next.js 화면 6종이 자체 usePolledQuery 훅(5분 폴링)으로 데이터를 렌더링함 *(D26 정정 — React Query 미사용)*
- [ ] 월간/분기 보고서가 요청 시 CSV(BOM+RFC4180 자체 구현)·PDF(최소 PDF 자체 구현)로 생성되어 ObjectStoragePort(LocalObjectStorage Mock) 업로드 후 서명 URL이 반환되고, 보고서 수치가 원천 집계와 일치하며 보고서 자동 생성률 ≥95% 달성 *(D26 정정 — 라이브러리 대신 자체 구현·Mock 스토리지)*
- [ ] DashboardMetric 유니크 제약 기반 멱등 upsert가 보장되고, BullMQ dashboard-metric-rollup(5분 주기+일/월 경계) 실행 및 원천 이벤트 발생 시 Redis 핫 캐시 무효화가 정상 동작함을 캐시 무효화 테스트로 증빙
- [ ] 기관별 정책값(support_policy)·적용 WelfareRule 버전이 read-only로 정확히 표시됨

**🔨 개발 단계 체크리스트**
- [x] 마이그레이션: DashboardMetric 소유 테이블 생성 (agency_id·program_id·metric_key·period 유니크 제약으로 멱등 upsert 보장)
- [ ] 집계 파이프라인 하이브리드 구현: BullMQ dashboard-metric-rollup 반복 잡 5분 주기 + 일/월 경계 등록
- [x] MetricCalculator 구현: 핵심 지표 10종을 (agency_id, program_id, period) 단위 SQL 집계로 산출
- [x] 예산 집행 계산기 구현: support_policy + Payout의 support_amount/employer_amount 합산으로 집행률·지원금·구인자 부담 분리
- [ ] 지표 캐싱 레이어 구현: Redis 핫 캐시 + DashboardMetric 영속 스냅샷 (키 규칙·TTL·무효화)
- [x] 소유 엔드포인트 5종 구현: overview/programs/{id}/risk-signals/reports/monthly/reports/export (agency_admin 역할 가드 + 기관 스코프)
- [x] 리포트 생성기 구현: CSV(BOM+RFC4180 자체 구현)·PDF(최소 PDF 자체 구현) 요청 시 생성 → ObjectStoragePort(LocalObjectStorage Mock) 업로드 → HMAC 서명 URL 반환 *(D26 정정 — 라이브러리 대신 자체 구현·Mock 스토리지)*
- [x] Next.js 대시보드 화면 6종 구현: Overview/Program/Map/Risk/Automation/Reports (자체 usePolledQuery 5분 폴링) *(D26 정정 — React Query 미사용)*
- [x] 기관별 정책값·룰 버전 확인 화면 구현(우선순위 S): support_policy·적용 WelfareRule.version read-only 표시
- [ ] 테스트: 지표 정합성(집계기 vs 원천 직접 쿼리)·보고서 수치 일치·RBAC 기관 스코프 격리·캐시 무효화

### M9 — 예외·관측성 하드닝 · `IMPL M9`

> **현황 (2026-12-06 대조 · LOG D26)**: 🔨 5/11 · ✅ 2/6 — 미완: `@Audit` 사용 핸들러 없음 · OTel 지표 reader 미구성 · M9 컨트롤러 이중 접두사(`/v3/v3/…`) · 이메일 라우팅·대시보드 배너 미구현 · BullMQ 미도입(InMemory 큐) · PITR 리허설·staging 시연 없음.

**🎯 마일스톤 골 (개발 검증 기준)**: staging에서 5종 자동화 실패(STT/통근/출근검증/지급/복지)를 강제 주입했을 때, 각 실패가 변조 불가능한 AuditEvent와 AutomationFailure로 누락 없이 기록되고 → 멱등하게 재시도되며 → 동일 원인 반복 시 정책 조정 후보로 집계·표시되고 → 운영 채널로 장애 알림이 발송되고 → Automation 대시보드에 자동화율/지급률(근무완료→지급 ≥98%)/노쇼율(≤3%) 및 실패·재시도 수치가 반영되는 전 흐름이 끊김 없이 시연되면, M9는 개발 완료 및 검증됨으로 인정한다.

**✅ 검증 체크 (완료 판정)**
- [ ] 강제 실패 주입 하네스로 5종(STT/통근/출근검증/지급/복지) 실패를 각각 주입하면 5건 모두 대응하는 AutomationFailure 레코드와 AuditEvent가 생성되고, 동기 경로(인터셉터)·비동기 경로(큐/스케줄러 이벤트 구독) 양쪽에서 기록 누락이 0건임을 로그/DB로 확인한다.
- [x] AuditEvent가 원본 payload를 저장하지 않고 PII 마스킹된 payload(JSON)와 정규화(키 정렬·PII 마스킹) 후 SHA-256 payload_hash를 보관함을 확인하고, payload 변조 시 해시 재산출 값이 불일치(변조 검출)함을 검증한다. *(D26 정정 — 마스킹 payload도 저장)*
- [x] 재시도 정책 엔진이 동일 idempotency_key(application_id+completion_proof_id)로 중복 처리하지 않고(멱등 보장) 지수 백오프로 재시도하며, 동일 원인 N회 초과 시 해당 실패 유형이 '정책값 조정 후보'로 플래그·집계됨을 관측한다.
- [ ] 지급 실패·외부 API 실패·알림 실패가 운영 채널(Slack/Webhook + 대시보드 배너 + 이메일)로 라우팅되어 발송되고, 알림 채널 자체 실패 시 무한루프 없이 채널 외 경로로 1회 기록됨을 확인한다.
- [ ] OpenTelemetry로 노출된 자동화율·지급률·노쇼율 메트릭이 Automation 대시보드에 표시되고, 강제 실패 주입 전후로 실패 수/재시도 수 카드 수치가 변화하며 KPI 목표(근무완료→지급 생성률 ≥98%, 무단 노쇼율 ≤3%)와 대조 가능함을 확인한다.
- [ ] 운영 하드닝 점검: 국내 리전 고정 및 dev/staging/prod 분리 확인, PostgreSQL PITR 백업·복구 리허설 1회 성공, 로그 PII 마스킹 적용, WelfareRule 룰 버전관리 절차가 문서·실행으로 증빙된다.

**🔨 개발 단계 체크리스트**
- [x] AuditEvent 스키마·조회 인덱스 확정 (actor_type·event_type·entity_type/id·payload_hash·correlation_id) — 본 마일스톤 소유 테이블, IMPL §3 교차참조
- [x] 감사 이벤트 카탈로그 12종(TRD §9.3 10개 사건 매핑, 지급 요청/성공/실패 분리) + AUTOMATION_FAILURE_CAPTURED 고정 및 사건별 entity_type·필수 payload 필드 명세 *(D26 정정 — 실제 12종)*
- [ ] 일괄 기록 메커니즘 구현: 전역 인터셉터(동기 요청 경로) + 도메인 이벤트 구독(비동기/큐 워커/스케줄러) 결합으로 전 구간 누락 방지
- [x] payload_hash 파이프라인 구현: 정규화(키 정렬·PII 마스킹) → 직렬화 → SHA-256, 원본 payload 비저장
- [x] 자동화 실패 분류기 구현: 5유형(STT/통근/출근검증/지급/복지)을 AutomationFailureType으로 분류하고 AutomationFailure 레코드 영속화 + AuditEvent 기록
- [ ] 재시도 정책 엔진 구현: BullMQ 지수 백오프·멱등키 가드·실패 원인별 카운터·동일 원인 N회 초과 시 정책값 조정 후보 플래그
- [ ] 장애 알림 디스패처 구현: 지급/외부 API/알림 실패를 Slack·Webhook + 대시보드 배너 + 이메일로 라우팅, 알림 채널 자체 실패의 무한루프 방지(채널 외 경로 기록)
- [ ] OpenTelemetry 지표 정의·계측: 자동화율/지급률/노쇼율 메트릭(카운터/게이지) 노출 및 Automation 대시보드 연동
- [ ] 운영 하드닝: 국내 리전 고정·dev/staging/prod 분리 확인·PostgreSQL PITR 백업/복구 리허설·Redis 큐 모니터링·로그 PII 마스킹 미들웨어·WelfareRule 룰 버전관리 운영 절차
- [x] 강제 실패 주입 테스트 하네스 구축: 5유형 각각을 환경 플래그/테스트 훅으로 주입하고 예외 이벤트·재시도·집계·알림을 검증
- [ ] staging 통합 시연: 5종 실패 주입 → AuditEvent/AutomationFailure 기록 → 멱등 재시도 → 원인 집계·정책 조정 후보 표시 → 운영 채널 알림 → Automation 대시보드 지표 반영 전 흐름 데모

---

## 6. 크리티컬 패스 & 슬랙

> `ROADMAP §8` / `IMPL §2`의 의존성 그래프를 **재게시하지 않는다.** 그 노드에 기간·슬랙만 부기한다.

### 6.1 최장 경로 (Critical Path)

```text
M0(20) → M1(12) → M3(29) → M4(19) → M5(29) → M6(19) → M9(16)   = 144 버퍼 pd
```

- **최장 폴(longest pole)**: **M3(29)·M5(29)** — 둘 다 Low 신뢰도(STT 정확도 / 통근 신호 현장 정확도). 일정 리스크가 여기에 집중된다.
- 크리티컬 패스 = 전체 버퍼 194pd 중 **144pd**가 직렬 의존. 나머지 50pd(M2·M7·M8 일부)는 병렬·슬랙 여지.

### 6.2 슬랙·병렬화 여지

| 마일스톤 | 슬랙/병렬 | 근거 |
|---|---|---|
| M2 | 슬랙 보유 | M3와 부분 병렬 가능(M1만 선행). M3가 크리티컬 패스이므로 M2는 여유 구간에 배치 |
| M7 | 슬랙 보유 | M5만 선행, M6와 병렬 가능 |
| M8 | 분할 착수 | M4+M7 충족 후 Overview부터 점진 착수(P2) → P3 고도화 |
| M9 | 분할 착수 | P2 말 착수 → P3 운영화 |

### 6.3 단축 레버

- M3·M5의 Low 버퍼(+60%)가 전체의 약 22pd를 차지 → **Phase 0 PoC(이슈 #4·#5) 조기 통과 시 밴드가 Med로 내려가며 버퍼 회수** 가능.

---

## 7. 외부 의존성·법무 게이트 일정

> Mock→실연동 전환의 **항목 목록**은 `IMPL §5`. 여기서는 **전환 시점**만 일정에 못 박는다.

| 외부 의존성 | 전환 시점 | 차단 마일스톤 |
|---|---|---|
| 본인인증 OTP (Mock→실연동) | G1 이후 인증 사업자 계약 시점 | M1 (Mock으로 비차단) |
| STT/TTS Cloud 폴백 | Phase 0 PoC(이슈 #5) 측정 후 판단 | M3 |
| NFC/BLE | Phase 0 PoC(이슈 #4) 통과 후 (G2~) | M5 (QR+GPS 우선으로 비차단) |
| PG/은행 실지급 | **전자금융 규제(이슈 #2) 통과 후 = G3 근처** | M6 (Mock 유지로 비차단) |
| 지도(Naver) 주소→좌표 | 주소 입력 필요 시점 (M2~M4) | M2/M4 (고정 좌표로 비차단) |
| 외부 신고·지급 API | 대행 범위(이슈 #7) 확정 후 (Phase 3 이후) | 지급 후속 (미연동) |

> **법무 게이트 우선 원칙** (`ROADMAP §6`): 이슈 #1(사업 지위)·#2(전자금융)는 코드보다 앞선다. 미해결 시 해당 구간은 Mock으로 진행하고 실연동을 차단하되, 비차단 작업은 계속 진행한다.

---

## 8. 게이트 기반 재계획 규칙

> 시간 기반 계획과 `ROADMAP`의 게이트 기반 원칙(`§1`: "각 Phase는 다음 단계를 여는 게이트를 가진다", `§8`: "단계는 사용자 수가 아니라 자동화 신뢰도와 법무 게이트 통과로 열린다")의 충돌을 **표기법으로 강제 관리**한다.

### 8.1 날짜 표기 규칙 (강제)

1. **게이트 다운스트림의 모든 날짜는 `G{n}+N주` 오프셋으로만 표기한다.** 절대 달력 날짜 금지.
2. **절대 날짜(T0+N주)는 Phase 0 / 첫 게이트(G1) 이전 구간에서만 허용한다.** Phase 0만이 외부 게이트에 선행하지 않는 datable 구간이기 때문이다.
3. 본 문서의 모든 타임라인 셀은 자신을 지배하는 게이트(G1/G2/G3)를 명시한다.

> ⚠️ **경고 (구조적 강제)**: 게이트 다운스트림의 날짜는 **확정 약속이 아니다.** `G2+16주`는 "G2 통과 시점으로부터 16주"이지 특정 달력 날짜가 아니다. 오프셋 표기 자체가 이 조건성을 강제한다 — 정부지원 신청서·B2G 제안서에 인용할 때 절대 날짜로 환산해 약속하지 말 것.

### 8.2 게이트 정의

| 게이트 | 통과 조건 (원본) | 외부 의존 |
|---|---|---|
| **G1** | Phase 0 통과 — `ROADMAP §2.3` (법무 의견 + QR/GPS·음성 PoC 측정값) | **있음 (법무 의견 — 무한 슬립 가능)** |
| **G2** | Phase 1 통과 — `ROADMAP §3.4` (프로토타입 데모 + KPI) | 없음 (내부 개발) |
| **G3** | Phase 2 통과 — `ROADMAP §4.4` (현장 KPI) | 있음 (거점·실데이터) |

### 8.3 재베이스 절차

게이트가 목표 시점에 통과하지 못하면:

1. **다운스트림 오프셋은 자동 보존된다.** `G{n}+N주`는 게이트 통과일 기준이므로, 게이트가 늦어도 오프셋 재계산은 불필요 — 절대 날짜만 자동 이동.
2. **외부 차단(법무·계약)으로 게이트가 막히면, Mock 우회 가능한 비차단 작업을 선행한다.** 예: 이슈 #2 미통과 시 M6는 Mock 상태머신까지 완성하고 실지급만 보류.
3. **§2.4 재추정 트리거 발동 시**, 해당 마일스톤 이후 버퍼를 밴드 상향(예: Med→Low)으로 재산정하고 §4 매트릭스를 갱신.

---

## 9. 일정 슬립 & 버퍼

> 스케줄 리스크 한정. 제품·법무 리스크 레지스터는 `ROADMAP §2.4·§4.5·§6`, `IMPL §7` 참조.

| 슬립 원인 | longest pole 영향 | 버퍼·회복 |
|---|---|---|
| M3 STT 정확도 미달 | 크리티컬 패스 직격 (Low +60% 반영) | 재확인 흐름·규칙사전 우선, Cloud 폴백은 PoC 후 판단 |
| M5 통근 신호 현장 정확도 | 크리티컬 패스 직격 (Low +60%) | QR+GPS만으로 목표 도달 시 NFC/BLE 연기 → 버퍼 회수 |
| G1 법무 의견 지연 | Phase 1 전체 시작 지연 | G-오프셋 보존으로 흡수, 비차단 PoC 선행 |
| 솔로 capacity 변동 | 전 구간 비례 확대 | §2.4 트리거 #1로 감지, 주 4pd 가정 재검토 |

**버퍼 사이징 원칙**: 버퍼는 마일스톤별 밴드(§2.3)에 내장되어 있고, 프로젝트 레벨 추가 버퍼는 두지 않는다(이중 계상 방지). longest pole(M3·M5)의 Low 버퍼가 사실상 프로젝트 버퍼 역할을 한다.

---

## 10. 추적·보고 cadence

| 항목 | 운영 방식 |
|---|---|
| **진행 지표** | 마일스톤별 (실측 pd / 버퍼 pd) 소진율, 크리티컬 패스 잔여 pd, §5 검증 체크(✅)·개발 체크리스트(🔨) 완료율 |
| **데모 체크포인트** | `IMPL §9` 3개 목표 참조 — M0~M4(관통 1차) / ~M6(완결 관통) / ~M9(운영 데모). 각 마일스톤 골(🎯)을 데모 합격 기준으로 사용 |
| **DoD 게이트** | 각 마일스톤 종료 시 §5 검증 체크(✅) 전원 충족 + `IMPL §10` 6개 체크리스트 검증 (API 인증·RBAC·로그 / 도메인 룰 단위테스트 / 외부 의존성 Mock / AuditEvent 기록 / staging 동작 / KPI 계측점) |
| **KPI 계측 시작** | M4부터 (`ROADMAP §7` 단계별 KPI 누적 뷰) |
| **재추정 점검** | 매 마일스톤 종료 시 §2.4 트리거 점검 → 해당 시 §4 매트릭스·§3 타임라인 갱신 |
| **게이트 평가** | G1/G2/G3 각 `ROADMAP` 게이트 체크리스트로 평가, 통과 전 다음 Phase 비용 미집행 |

---

## 11. 자원·역할 가정

| 가정 | 값 | 변동 시 영향 |
|---|---|---|
| 개발 인력 | 솔로 1명 (풀스택: 백엔드 NestJS + Android Kotlin + Next.js) | 인원 증가 시 M2/M7/M8 병렬화로 단축 가능 |
| 주당 가용 | 4 ideal pd | §2.4 트리거 #1 |
| 외부 협력 | 법무(이슈 #1·#2), 인증 사업자, B2G 거점 | 게이트 G1·G3의 외부 의존 (§8.2) |
| 인프라 | 국내 리전 클라우드, dev/staging/prod 분리 (`TRD §13`) | M9에서 운영화 |

> 인원이 늘면 스파인은 유지하되 §6.2 슬랙 구간(M2·M7·M8)을 병렬 트랙으로 분리한다. 크리티컬 패스(M0→M1→M3→M4→M5→M6→M9)는 직렬 의존이라 단축 효과가 제한적이다.

---

## 12. 부록

### 12.1 마일스톤 검증 골·개발 항목 인덱스

마일스톤별 상세 검증 골(🎯)·검증 체크(✅)·개발 TODO(🔨)는 **§5** 참조. 한 줄 목표·Phase 매핑:

| M | 한 줄 목표 (원본: `IMPL`) | Phase | 골·TODO |
|---|---|---|---|
| M0 | 3개 웹 클라이언트가 인증된 요청을 보낼 수 있는 기반·인프라·CI | 0→1 | §5 M0 |
| M1 | 휴대폰 인증·역할 분리·프로필·계좌 토큰화 | 1 | §5 M1 |
| M2 | 구인자 1분 아이콘 공고 등록 → `status=open` | 1 | §5 M2 |
| M3 | 시니어 음성 접수 → 시간·작업·거리·강도·지급선호 슬롯 구조화 | 1 | §5 M3 |
| M4 | 후보 1~3개 2분 내 자동 산출 → 원터치 신청·확정 (관통 1차) | 1 | §5 M4 |
| M5 | 픽업→탑승→도착→출근/퇴근 전자 이벤트 + 근무완료 자동 판정 | 2 | §5 M5 |
| M6 | 근무완료 트리거 멱등 지급 + 룰 기반 세금·지원금·복지 안내 | 2 | §5 M6 |
| M7 | 신뢰 점수·위험 신호가 매칭·노쇼예방·알림에 실제 반영 | 2 | §5 M7 |
| M8 | 기관이 취합 없이 사업별 자동화·성과·예산·위험 실시간 관제 | 2→3 | §5 M8 |
| M9 | 자동화 실패의 이벤트화·재시도·감사·관측성·운영 표준화 | 3 | §5 M9 |

### 12.2 문서 완료 수용 기준 (게이트)

이 문서(`PLAN`)는 아래를 **모두** 만족할 때 "완료·양호"다.

- [x] **레이어 순수성**: 코드 블록·DDL·API 구현 명세 0. 마일스톤 개발 TODO(§5)는 실행 체크리스트 형태로 포함하되 상세는 `IMPL` 교차참조 (§1.2 의도적 예외)
- [x] **참조 무결성**: 모든 교차참조가 실존·정확한 섹션 번호로 해소 (줄번호·임의 번호 표기 금지)
- [x] **추정 규율**: §4 매트릭스 전 행이 ideal pd(≠달력일 명시)+신뢰도+버퍼+선행+게이트+DoD 보유, 빈칸 0
- [x] **Capacity 앵커**: 솔로 4 ideal pd/주 명시, §3 타임라인이 이로부터 도출 (§2.2)
- [x] **게이트 조건부 강제**: 게이트 다운스트림 날짜 전부 `G{n}+N주` 오프셋, 절대날짜는 Phase 0만, 경고를 표기법으로 구조 강제 (§8.1)
- [x] **재베이스 규칙**: 발화 조건 목록(§2.4) + 게이트 슬립 회복 경로(§8.3)
- [x] **크리티컬 패스 = 주석만**: §6이 ROADMAP §8 그래프에 기간·슬랙만 부기, 그래프 재게시 없음
- [x] **스파인 근거 기록**: §1.3 ADR
- [x] **마일스톤 개발 TODO 포함 (v2)**: §5가 M0~M9 각각의 개발 항목을 체크리스트로 명시 (사용자 요구)
- [x] **마일스톤별 검증 골 명시 (v3)**: §5가 M0~M9 각각에 🎯 골과 ✅ 검증 체크박스를 보유
- [x] **추적 cadence 운용 가능**: §10 진행 지표·데모 체크포인트·DoD 게이트 운영 정의

### 12.3 변경 이력

| 버전 | 일자 | 변경 |
|---|---|---|
| v1.0 | 2026-06-18 | 최초 작성. Planner→Architect→Critic 합의(ralplan): 시간축 스파인 + 마일스톤 참조 매트릭스 + 게이트 조건부 표기법 |
| v2.0 | 2026-06-18 | **§5 "마일스톤별 개발 TODO" 추가** — M0~M9 각각의 개발 항목을 실행 체크리스트로 명시. §1.2 비중복 원칙에 의도적 예외 명문화, 섹션 번호 재정렬(크리티컬패스 §6~), 수용 기준에 TODO 포함 기준 추가 |
| v3.0 | 2026-06-18 | §5에 마일스톤별 검증 골(🎯)·검증 체크(✅)·개발 체크리스트(🔨) 추가. 개발 단계마다 체크박스로 완료 표시, 마일스톤 골로 개발 검증 가능하도록 구조화 |
| **v3.1** | 2026-12-06 | §5 체크 상태를 실제 구현과 대조해 정합화(🔨 106/132 · ✅ 20/62 `[x]`), 마일스톤별 현황 줄 추가, 웹앱 전환·실제 구현과 다른 문구 정정(*D26 정정* 표기). LOG D26 |

---

> 함께 보기: **무엇을 만드나(상세)** = `IMPLEMENTATION.md` · **언제·왜 단계가 열리나** = `ROADMAP.md` · **제품·기술 근거** = `PRD`·`TRD`. 이 문서는 그 사이의 **시간·일정·검증 골·개발 TODO·추적 계층**이다.
