# BUG_INTEGRATION_v1 — 실 DB 통합 테스트로 드러난 결함과 수정

실 PostgreSQL(PostGIS)+Redis 에 대해 통합 테스트(`apps/backend/test/*.int-spec.ts`)를 추가·실행하면서,
Prisma 를 모킹한 494개 단위 테스트가 통과함에도 **실제 DB/실제 앱 배선에서만 드러나는** 결함 4건을 발견했다.
모두 단위 테스트로는 검증 불가능한 영역(geography NOT NULL, 스키마 드리프트, 상태 머신 시작 상태, 글로벌 JwtModule 기본 옵션 충돌)이며,
어서션을 약화하거나 테스트를 건너뛰지 않고 **프로덕션 코드의 근본 원인을 수정**했다.

---

## BUG-INT-1 — Job 생성 시 site_geog(geography NOT NULL) 미기록 → INSERT 실패

- 증상(Symptom)
  - 실 DB 에 대해 `POST /v3/jobs`(또는 `JobService.create`/`cloneFrom`) 호출 시
    `PrismaClientKnownRequestError P2011: Null constraint violation on (site_geog)` 로 INSERT 실패.
  - 단위 테스트는 `prisma.job.create` 를 모킹하므로 통과(실 DB 의 NOT NULL geography 컬럼을 보지 못함).
- 원인(Cause)
  - 라이브 DB 의 `job.site_geog` 는 `geography(Point,4326) NOT NULL`, `job.pickup_geog` 는 nullable +
    CHECK `job_pickup_consistent`(pickup_required=false OR pickup_geog IS NOT NULL).
  - 그러나 Prisma 스키마는 geography 컬럼을 매핑하지 않고(보조 `site_lat/lng` 만 매핑) `JobService.create` 는
    `prisma.job.create` 로 lat/lng 만 기록했다. geography 컬럼은 비어 NOT NULL 위반.
  - 마이그레이션 주석은 "lat/lng → geography 동기화는 service 레이어 책임"이라 명시했으나 실제 구현이 없었다.
- 수정(Fix)
  - `apps/backend/src/modules/job/job.repository.ts` 신설: `JobRepository.createWithGeog` 가
    단일 `INSERT … RETURNING` 으로 `site_geog = ST_SetSRID(ST_MakePoint(lng,lat),4326)::geography`,
    그리고 픽업이 필요+좌표 있을 때만 `pickup_geog` 를 채운다(없으면 NULL → CHECK 만족).
    모든 값은 `Prisma.sql` 파라미터 바인딩(인젝션 방지). `updated_at` 은 DB 기본값이 없어 `now()` 로 명시.
  - `JobService.create`/`cloneFrom` 이 `prisma.job.create` 대신 `JobRepository.createWithGeog` 를 사용.
  - 검증: `test/postgis-geo.int-spec.ts` — `ST_X/ST_Y(site_geog)` 왕복 일치, SRID=4326, pickup NULL/NOT NULL 분기.

---

## BUG-INT-2 — M5 테이블(mobility_plan/boarding_event/attendance_event) Prisma 스키마 드리프트

- 증상(Symptom)
  - 실 DB 에 대해 `prisma.mobilityPlan.*`, `prisma.boardingEvent.*`, `prisma.attendanceEvent.*` 호출이
    `P2022: The column ... does not exist`(예: `mobility_plan.pickup_lat`, `boarding_event.geo_lat`)로 실패.
  - 통근/탑승/출근 전 경로가 실 DB 에서 동작 불가(단위 테스트는 Prisma 모킹이라 통과).
- 원인(Cause)
  - 라이브 DB 는 좌표를 단일 geography 컬럼(`mobility_plan.pickup_point` NOT NULL, `boarding_event.geo`,
    `attendance_event.geo`)으로 저장하고, `pickup_lat/lng`·`geo_lat/lng` 보조 컬럼은 **존재하지 않는다**.
  - 반면 Prisma 스키마는 `pickupLat/pickupLng`, `geoLat/geoLng` 를 매핑해 모든 기본 SELECT/INSERT 가 없는 컬럼을 참조.
- 수정(Fix)
  - `apps/backend/prisma/schema.prisma`: 세 모델의 phantom lat/lng 필드를 제거하고 geography 컬럼을
    `Unsupported("geography(Point, 4326)")` 로 매핑(`pickupPoint`, `geo`). `prisma generate` 재실행.
  - `apps/backend/src/modules/mobility/mobility.repository.ts`(MobilityRepository/BoardingRepository),
    `apps/backend/src/modules/attendance/attendance.repository.ts`(AttendanceRepository) 신설:
    CREATE 와 좌표 READ 를 raw SQL 로 처리. 쓰기는 `ST_SetSRID(ST_MakePoint(lng,lat),4326)::geography`,
    읽기는 `ST_Y(geo::geometry) AS geoLat, ST_X(geo::geometry) AS geoLng`(plan 은 pickup_point 동일).
  - `MobilityService`/`AttendanceService` 가 해당 CREATE/좌표 READ 를 repo 메서드로 호출하도록 배선.
    좌표가 불필요한 `mobilityPlan.update`·scalar `findUnique` 등은 Unsupported 컬럼이 자동 제외되어 그대로 사용.
  - raw 쿼리의 UNIQUE 위반은 `P2002` 가 아니라 `P2010`(+ `meta.code=23505`)로 던져지므로,
    `MobilityService` 의 jti 재사용 409 매핑(`isUniqueViolation`)이 두 코드를 모두 인식하도록 보강.
  - 검증: `test/walking-skeleton.int-spec.ts` 가 통근계획 생성·탑승·출근을 실 DB 로 관통.

---

## BUG-INT-3 — 신청 확정 시 Job 상태 전이 `open → filled` 불법(409)으로 항상 실패

- 증상(Symptom)
  - 실 흐름(공고 생성→매칭→신청→확정)에서 `POST /v3/applications/{id}/confirm` 이
    `409 Conflict: illegal transition: open -> filled` 로 실패. 정원 충족 공고를 영원히 filled 로 만들 수 없다.
- 원인(Cause)
  - Job 상태 머신은 `open ▶ matching ▶ filled` 만 허용한다(`open→filled` 불법).
  - 그러나 프로덕션 어디에서도 Job 을 `matching` 으로 승급하지 않는다. 갓 생성된 `open` 공고는
    확정 시 `ApplicationService.confirm → afterConfirm` 이 곧바로 `jobs.transition(jobId,'filled')` 를 호출 → 불법.
  - 단위 테스트는 Job 초기 상태를 `matching` 으로 고정해 이 시작-상태 갭을 가렸다.
- 수정(Fix)
  - `apps/backend/src/modules/match/application.service.ts` `afterConfirm`:
    첫 확정 시 Job 이 `open` 이면 먼저 `open → matching` 으로 승급한 뒤, 정원 충족이면 `matching → filled` 로 전이.
    (상태 머신/가드는 그대로, 진입 경로만 정상화. 멱등·정원 초과 처리 로직 불변.)
  - 검증: `test/walking-skeleton.int-spec.ts` — 확정 후 `job.status === 'filled'` 확인.

---

## BUG-INT-4 — 탑승 토큰 발급이 글로벌 JwtModule 기본 expiresIn 과 충돌(500)

- 증상(Symptom)
  - 실 앱에서 `GET /v3/applications/{id}/mobility-plan`(탑승 JWS 토큰 발급) 이
    `500: Bad "options.expiresIn" option the payload already has an "exp" property` 로 실패.
  - 단위 테스트는 `new JwtService({ secret })`(기본 expiresIn 없음)로 토큰 서비스를 생성해 충돌이 발생하지 않았다.
- 원인(Cause)
  - 앱은 `JwtModule.registerAsync({ signOptions: { expiresIn: '1d' } })` 로 전역 등록된다.
  - `BoardingTokenService.issue` 는 페이로드에 `exp` 를 직접 넣으면서 서명했는데, 주입된 글로벌 JwtService 의
    기본 `expiresIn` 이 함께 적용되어 jsonwebtoken 이 "payload already has exp" 로 거부했다.
- 수정(Fix)
  - `apps/backend/src/modules/mobility/boarding-token.service.ts`:
    `exp` 를 페이로드가 아니라 sign 옵션 `expiresIn`(픽업+afterMin 까지의 초)으로 지정해 글로벌 기본값을 덮어쓴다.
    하한(beforeMin)은 기존 동작과 동일하게 검증에서 nbf 로 강제하지 않는다(verify 는 서명/aud/exp/형식만 확인).
    `expiresAt` 반환값과 만료/위조/aud/형식 검증 의미는 그대로 보존.
  - 검증: `test/walking-skeleton.int-spec.ts` 가 토큰 발급→탑승 기록을 실 DB 로 관통. 기존 토큰 단위 테스트도 통과.

---

## 회귀 확인(Regression)

- `npm run test:int` (실 DB) — 5 suites / 12 tests 전부 통과. 연속 2회 실행 모두 통과(재시작 안전: TRUNCATE CASCADE + WelfareRule 재시드).
- `npm test` (단위) — 71 suites / 494 tests 전부 통과(드리프트 대응으로 mobility/attendance/job 단위 스펙의 Prisma 모킹을
  repo 모킹으로 교체했으나 어서션은 약화하지 않음). 참고: `ENABLE_NFC_BLE=true` 단위 테스트는 본 작업 이전부터 실패하던
  잠복 결함(아래)으로, 함께 수정해 494 전부 green.
- `npm run build` / `npm run lint` — 에러 0.

### (부수) 잠복 단위 테스트 결함 — ENABLE_NFC_BLE 설정 오버라이드가 .env 에 덮임
- 증상: `mobility.service.spec.ts` 의 `ENABLE_NFC_BLE=true 면 nfc 허용` 이 클린 트리에서도 실패(422).
- 원인: `@prisma/client` 임포트가 `.env` 를 `process.env` 로 로드하고(`ENABLE_NFC_BLE=false`),
  `ConfigService.get` 이 주입 config 보다 `process.env` 를 우선해 테스트 오버라이드가 무력화됨.
- 수정: 해당 스펙의 `build()` 에서 오버라이드를 우선 조회하는 ConfigService 래퍼를 사용(프로덕션 동작 불변).
