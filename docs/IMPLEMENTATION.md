# 틈새알바 — 구현 실행 계획 (IMPLEMENTATION)

| 항목 | 내용 |
|---|---|
| 문서 종류 | Implementation Plan |
| 제품명 | 틈새알바 — 지방 시니어 일자리 자동화 운영 인프라 |
| 문서 버전 | v1.0 |
| 작성일 | 2026-06-16 |
| 기준 문서 | `PRD.md`, `TRD.md` |
| 대상 범위 | MVP 전체 (시니어 앱 / 구인자 앱 / AI 매칭·자동화 백엔드 / 기관 관제 대시보드) |
| 실행 전제 | 솔로~소규모(1~3인) 개발. 현실적 우선순위와 점진적 구축에 초점 |

---

## 0. 이 문서의 목적과 읽는 법

이 문서는 PRD/TRD의 "무엇을/왜"를 **"언제·어떤 순서로·무엇을 산출하며 만든다"**로 번역한 실행 계획이다.
전략 단계(Phase 0~3)는 `ROADMAP.md`가 담당하고, 이 문서는 **MVP를 실제 코드로 만드는 마일스톤 단위 작업 분해**에 집중한다.

- **솔로/소규모 전제**: 한 번에 하나의 수직 슬라이스를 끝까지 연결한다. 모듈 12개를 동시에 착수하지 않는다.
- **수직 슬라이스 우선(Walking Skeleton)**: "음성 접수 → 매칭 → 통근 → 출근 → 지급 → 리포트" 한 줄기를 가짜 데이터로라도 먼저 관통시키고, 그다음 각 구간을 깊게 판다.
- **외부 의존성 격리**: STT/TTS, 지도, PG/은행, NFC는 모두 인터페이스 뒤로 숨기고 Mock 구현으로 시작한다. 실연동은 PoC가 끝난 구간부터 교체한다.

---

## 1. 기술 스택 확정 (TRD 기준)

| 영역 | 기술 | MVP 착수 시 결정 |
|---|---|---|
| 시니어/구인자 앱 | Kotlin + Jetpack Compose | 단일 코드베이스, 역할별 빌드 플레이버 분리 검토 |
| 기관 대시보드 | Next.js (App Router) + TypeScript | 읽기 중심 SSR/CSR 혼합 |
| 백엔드 | NestJS + TypeScript, 도메인 모듈 | 모놀리식 모듈러(단일 배포) 시작 |
| DB | PostgreSQL + PostGIS | 단일 DB 인스턴스, 마이그레이션 도구 도입 |
| 큐/캐시 | Redis + BullMQ | 지급·알림·재시도 큐 |
| STT/TTS | Android SpeechRecognizer(온디바이스) + Cloud 폴백 | 온디바이스 우선, Cloud는 인터페이스 뒤 |
| 지도 | Naver Map SDK/API | 국내 주소·좌표 |
| 인증 | 휴대폰 본인인증 + JWT/OAuth2, RBAC | OTP→JWT, 역할 4종 |
| 통근 확인 | QR/NFC/GPS/BLE(optional) | QR+GPS 먼저, NFC/BLE 후속 |
| 지급 | PG/펌뱅킹/오픈뱅킹 | Mock 어댑터 → 실연동 단계화 |
| 관측성 | OpenTelemetry + 구조화 로그 | 자동화율·지급률·노쇼율 지표화 |

> **솔로 개발 결정**: 백엔드는 마이크로서비스가 아니라 **모듈러 모놀리식**으로 시작한다. TRD ADR-02의 도메인 모듈(Auth/Voice/Job/Match/Mobility/Attendance/Welfare/Payout/Trust/B2G/Notification/Audit)은 **NestJS 모듈 경계**로 유지하되 한 프로세스로 배포한다. 분리는 부하·팀 규모가 커질 때로 미룬다.

---

## 2. 모듈 의존성 지도

작업 순서를 결정하는 핵심은 의존성이다. 아래 화살표는 "A가 B를 필요로 한다"를 의미한다.

```text
Auth/Identity ──┬─> Job ──> Match ──> Application
                │            ▲            │
                │            │            ▼
        SeniorProfile        │        Mobility ──> Attendance ──> WorkCompletionProof
        EmployerProfile      │                                          │
                │            │                                          ▼
            Voice/NLU ───────┘                                       Payout ──> PayoutLedger
                                                                        │
        Welfare/Compliance ──> (Match 하드필터, Payout 계산)            │
        Trust/Risk ──────────> (Match 점수, 노쇼 예방)                  │
        Audit ───────────────> (전 구간 이벤트 기록) <─────────────────┘
        Notification ────────> (전 구간 알림)
        B2G/Dashboard ───────> (전 구간 집계 read-only)
```

**기반(먼저 必)**: Auth/Identity, Audit, Notification, 공통 데이터 스키마.
**핵심 줄기**: Job → Match → Application → Mobility → Attendance → WorkCompletionProof → Payout.
**횡단 관심사**: Welfare/Compliance, Trust/Risk는 Match/Payout에 주입되는 룰. Audit/Notification/Dashboard는 전 구간을 가로지른다.

---

## 3. 마일스톤 계획

각 마일스톤은 **데모 가능한 산출물**로 끝난다. 솔로 개발 기준 순차 진행을 권장하나, M3~M6은 백엔드 우선 후 앱이 따라붙는 형태로 일부 병렬화 가능.


### M0 — 프로젝트 기반 (Foundation)

**목표**: 빈 화면이라도 4개 클라이언트(시니어 앱 / 구인자 앱 / 기관 대시보드 / (옵션) 키오스크)가 백엔드에 인증된 요청을 보낼 수 있다. 12개 도메인 모듈의 빈 골격, 로컬 도커 인프라, 마이그레이션 도구, API Gateway 횡단 관심사(인증/RBAC/Rate limit/구조화 로그), OpenTelemetry 배선, CI(dev/staging/prod 분리)가 준비되어 이후 마일스톤이 "코드를 채우기만" 하면 되는 상태로 만든다.

**선행 조건(의존성)**: 없음 (시작점). 단, 외부 의존성(STT/TTS·지도·PG·OTP)은 본 마일스톤에서 인터페이스 자리만 만들고 실연동하지 않는다.

**데모 산출물**:
- `GET /v3/health` → 200, DB/Redis 연결 상태 포함 JSON 반환.
- 앱/대시보드에서 발급된 JWT(또는 dev용 더미 토큰)로 보호된 엔드포인트 호출 성공, 무토큰 시 401.
- `docker compose up`으로 PostgreSQL+PostGIS·Redis가 기동되고, 마이그레이션이 `User` 테이블을 생성한다.
- CI 파이프라인(lint+test+build)이 PR에서 녹색으로 통과한다.

---

#### 1. 상세 작업 분해

1. **레포 구조 확정**: 모노레포(pnpm workspace + Turborepo)로 시작한다. 솔로/소규모 전제에서 백엔드·대시보드는 TypeScript를 공유하므로 모노레포가 의존성·CI 관리에 유리하다. 안드로이드는 동일 레포 `apps/android/`에 Gradle 멀티모듈로 둔다(별도 레포로 분리해도 무방, 본 문서는 모노레포 기준).
2. **백엔드 부트스트랩**: `nest new` 기반 NestJS 프로젝트 생성, `main.ts`에서 글로벌 파이프(`ValidationPipe`)·글로벌 가드·글로벌 인터셉터·글로벌 예외 필터 등록.
3. **12개 도메인 모듈 빈 골격 생성**: TRD ADR-02 모듈 경계를 NestJS 모듈 폴더로 생성(아래 1.2). 각 모듈은 빈 `*.module.ts`만 두고 `AppModule`에 등록한다. 분리 배포는 하지 않는다(모듈러 모놀리식).
4. **docker-compose 작성**: PostgreSQL+PostGIS, Redis 서비스 정의(아래 4). 헬스체크·볼륨·포트 매핑 포함.
5. **마이그레이션 도구 결정 및 도입**: **Prisma 채택**(아래 5의 근거). `schema.prisma`에 `User` 모델 정의 → 첫 마이그레이션 생성·적용.
6. **API Gateway 횡단 관심사 구현**: `JwtAuthGuard`, `RolesGuard`(RBAC), Rate limit(`@nestjs/throttler`), `RequestLoggingInterceptor`(구조화 로그, 요청ID 부여). 아래 6.
7. **OpenTelemetry 배선**: `instrumentation.ts`를 `main.ts`보다 먼저 로드하도록 구성(`node --require`). OTLP exporter는 dev에서 콘솔, staging/prod에서 collector로 분기. 아래 OTel 항목.
8. **헬스 엔드포인트**: `@nestjs/terminus` 기반 `GET /v3/health`(아래 API 명세). 인증 면제.
9. **안드로이드 골격**: 단일 코드베이스 + 2개 빌드 플레이버(`senior`, `employer`). Compose Navigation으로 빈 화면 네비게이션, Hilt DI, Retrofit으로 `/v3/health` 호출 확인.
10. **Next.js 대시보드 부트스트랩**: App Router, 로그인 화면(폼만, 인증은 M1 연동 전까지 더미), 보호 레이아웃 골격.
11. **CI 구성**: GitHub Actions로 lint/test/build. `.env.example`과 dev/staging/prod 환경 분리(아래 .env, GitHub Actions).
12. **DoD 확인**: 아래 완료 기준 체크리스트 충족.

#### 1.1 권장 디렉터리 트리

```text
tmse-alba/
├─ apps/
│  ├─ backend/                  # NestJS 모듈러 모놀리식
│  │  ├─ src/
│  │  │  ├─ main.ts
│  │  │  ├─ instrumentation.ts  # OTel 초기화 (main보다 먼저 로드)
│  │  │  ├─ app.module.ts
│  │  │  ├─ common/             # 횡단 관심사 (Gateway 레이어)
│  │  │  │  ├─ guards/          # jwt-auth.guard.ts, roles.guard.ts
│  │  │  │  ├─ interceptors/    # request-logging.interceptor.ts
│  │  │  │  ├─ decorators/      # roles.decorator.ts, public.decorator.ts, current-user.decorator.ts
│  │  │  │  ├─ filters/         # all-exceptions.filter.ts
│  │  │  │  ├─ logger/          # pino 기반 structured logger
│  │  │  │  └─ prisma/          # prisma.module.ts, prisma.service.ts
│  │  │  ├─ health/             # health.controller.ts, health.module.ts
│  │  │  └─ modules/            # 12개 도메인 모듈 (1.2)
│  │  │     ├─ auth/  voice/  job/  match/  mobility/  attendance/
│  │  │     ├─ welfare/  payout/  trust/  b2g/  notification/  audit/
│  │  ├─ prisma/
│  │  │  ├─ schema.prisma
│  │  │  └─ migrations/
│  │  ├─ test/
│  │  ├─ .env.example
│  │  ├─ nest-cli.json
│  │  ├─ tsconfig.json
│  │  └─ package.json
│  ├─ dashboard/                # Next.js (App Router)
│  │  ├─ src/
│  │  │  ├─ app/
│  │  │  │  ├─ (auth)/login/page.tsx
│  │  │  │  ├─ (protected)/layout.tsx
│  │  │  │  └─ layout.tsx  page.tsx
│  │  │  ├─ lib/api.ts          # 백엔드 API 클라이언트
│  │  │  └─ components/
│  │  ├─ .env.local.example
│  │  └─ package.json
│  └─ android/                  # Kotlin + Jetpack Compose (single codebase, 2 flavors)
│     ├─ app/
│     │  ├─ src/
│     │  │  ├─ main/java/kr/tmse/alba/
│     │  │  │  ├─ TmseApp.kt           # @HiltAndroidApp
│     │  │  │  ├─ MainActivity.kt
│     │  │  │  ├─ navigation/AppNavHost.kt
│     │  │  │  ├─ core/network/         # Retrofit, HealthApi
│     │  │  │  └─ feature/home/HomeScreen.kt
│     │  │  ├─ senior/                  # flavor: 시니어 앱 리소스
│     │  │  └─ employer/                # flavor: 구인자 앱 리소스
│     │  └─ build.gradle.kts            # productFlavors { senior; employer }
│     └─ settings.gradle.kts
├─ packages/
│  └─ shared-types/             # 백엔드↔대시보드 공유 DTO/타입 (선택)
├─ infra/
│  └─ docker-compose.yml
├─ .github/workflows/ci.yml
├─ turbo.json
├─ pnpm-workspace.yaml
└─ package.json
```

#### 1.2 NestJS 도메인 모듈 12개 빈 골격

12개 이름은 TRD ADR-02와 1:1 매핑한다. 각 모듈은 M0 시점에 **빈 모듈 파일만** 두고 컨트롤러/서비스는 후속 마일스톤에서 채운다.

| 폴더 | 모듈 클래스 | 담당 마일스톤 | TRD 도메인 |
|---|---|---|---|
| `modules/auth` | `AuthModule` | M1 | Auth/Identity |
| `modules/voice` | `VoiceModule` | M3 | Voice/NLU |
| `modules/job` | `JobModule` | M2 | Job |
| `modules/match` | `MatchModule` | M4 | Match |
| `modules/mobility` | `MobilityModule` | M5 | Mobility |
| `modules/attendance` | `AttendanceModule` | M5 | Attendance |
| `modules/welfare` | `WelfareModule` | M6 | Welfare/Compliance |
| `modules/payout` | `PayoutModule` | M6 | Payout |
| `modules/trust` | `TrustModule` | M7 | Trust/Risk |
| `modules/b2g` | `B2gModule` | M8 | B2G/Dashboard |
| `modules/notification` | `NotificationModule` | (전 구간) | Notification |
| `modules/audit` | `AuditModule` | (전 구간) | Audit |

빈 모듈 파일 구조(예: `modules/auth/auth.module.ts`):

```typescript
import { Module } from '@nestjs/common';

@Module({
  imports: [],
  controllers: [], // M1에서 AuthController 추가
  providers: [],   // M1에서 AuthService 등 추가
  exports: [],
})
export class AuthModule {}
```

`app.module.ts`에 12개 모듈 + 공통 인프라 등록:

```typescript
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD, APP_INTERCEPTOR, APP_FILTER } from '@nestjs/core';
import { PrismaModule } from './common/prisma/prisma.module';
import { HealthModule } from './health/health.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { RequestLoggingInterceptor } from './common/interceptors/request-logging.interceptor';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
// 12 domain modules
import { AuthModule } from './modules/auth/auth.module';
import { VoiceModule } from './modules/voice/voice.module';
import { JobModule } from './modules/job/job.module';
import { MatchModule } from './modules/match/match.module';
import { MobilityModule } from './modules/mobility/mobility.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { WelfareModule } from './modules/welfare/welfare.module';
import { PayoutModule } from './modules/payout/payout.module';
import { TrustModule } from './modules/trust/trust.module';
import { B2gModule } from './modules/b2g/b2g.module';
import { NotificationModule } from './modules/notification/notification.module';
import { AuditModule } from './modules/audit/audit.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env'] }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]), // 분당 100req 기본
    PrismaModule,
    HealthModule,
    AuthModule, VoiceModule, JobModule, MatchModule, MobilityModule,
    AttendanceModule, WelfareModule, PayoutModule, TrustModule,
    B2gModule, NotificationModule, AuditModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },   // 1순위: 인증
    { provide: APP_GUARD, useClass: RolesGuard },      // 2순위: RBAC
    { provide: APP_INTERCEPTOR, useClass: RequestLoggingInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
```

---

#### 2. 데이터 스키마 (M0 소유 테이블)

M0가 소유하는 테이블은 **`User`만**이다(부트스트랩 목적). `SeniorProfile`/`EmployerProfile`/`Agency` 등은 M1 소유이므로 여기서 정의하지 않고 이름으로만 참조한다. `role`/`auth_status`는 TRD §6 논리 모델을 그대로 따른다.

Prisma 모델 정의:

```prisma
// prisma/schema.prisma (발췌)
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider   = "postgresql"
  url        = env("DATABASE_URL")
  extensions = [postgis] // PostGIS 확장 (preview: postgresqlExtensions)
}

enum UserRole {
  senior
  employer
  agency_admin
  system
}

enum AuthStatus {
  pending   // 인증 진행 전/중
  verified  // 본인인증 완료
  suspended // 정지
}

model User {
  id         String     @id @default(uuid()) @db.Uuid
  role       UserRole
  name       String     @db.VarChar(100)
  phone      String     @unique @db.VarChar(20) // E.164 정규화 저장
  birthYear  Int?       @map("birth_year")      // 시니어 연령 계산용, nullable
  authStatus AuthStatus @default(pending) @map("auth_status")
  createdAt  DateTime   @default(now()) @map("created_at")
  updatedAt  DateTime   @updatedAt @map("updated_at")

  @@index([role])
  @@index([authStatus])
  @@map("users")
}
```

생성되는 DDL(참고, 마이그레이션 SQL 핵심):

```sql
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TYPE "UserRole" AS ENUM ('senior', 'employer', 'agency_admin', 'system');
CREATE TYPE "AuthStatus" AS ENUM ('pending', 'verified', 'suspended');

CREATE TABLE "users" (
  "id"          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "role"        "UserRole" NOT NULL,
  "name"        VARCHAR(100) NOT NULL,
  "phone"       VARCHAR(20) NOT NULL,
  "birth_year"  INTEGER,
  "auth_status" "AuthStatus" NOT NULL DEFAULT 'pending',
  "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"  TIMESTAMP(3) NOT NULL,
  CONSTRAINT "users_phone_key" UNIQUE ("phone")
);
CREATE INDEX "users_role_idx" ON "users" ("role");
CREATE INDEX "users_auth_status_idx" ON "users" ("auth_status");
```

> PostGIS 확장은 M0에서 활성화만 해 둔다(`CREATE EXTENSION`). 좌표 컬럼(GiST 인덱스)은 `Job`/`MobilityPlan` 소유 마일스톤(M2/M5)에서 추가한다. 본 마일스톤은 좌표 테이블을 만들지 않는다.

---

#### 3. API 명세 (M0 소유 엔드포인트)

M0가 소유하는 엔드포인트는 `GET /v3/health` 하나다. 인증 미들웨어 동작 확인용 보호 라우트는 M1 이후 채워지므로 여기서 정의하지 않는다.

##### `GET /v3/health`

| 항목 | 값 |
|---|---|
| 메서드/경로 | `GET /v3/health` |
| 인증 | 불필요 (`@Public()`) |
| 허용 역할(RBAC) | 전체 공개 (인증/역할 검사 면제) |
| Rate limit | 적용 (분당 100, 기본 정책) |
| 정상 상태코드 | `200 OK` |
| 비정상 상태코드 | `503 Service Unavailable` (DB/Redis 다운 시) |

요청: 본문 없음.

정상 응답(200) JSON 예시:

```json
{
  "status": "ok",
  "info": {
    "database": { "status": "up" },
    "redis": { "status": "up" }
  },
  "error": {},
  "details": {
    "database": { "status": "up" },
    "redis": { "status": "up" }
  },
  "version": "3.0.0",
  "env": "dev"
}
```

비정상 응답(503) JSON 예시:

```json
{
  "status": "error",
  "info": { "redis": { "status": "up" } },
  "error": { "database": { "status": "down", "message": "connection refused" } },
  "details": {
    "database": { "status": "down", "message": "connection refused" },
    "redis": { "status": "up" }
  }
}
```

컨트롤러 골격:

```typescript
// src/health/health.controller.ts
import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck, HealthCheckService, PrismaHealthIndicator,
} from '@nestjs/terminus';
import { Public } from '../common/decorators/public.decorator';
import { PrismaService } from '../common/prisma/prisma.service';
import { RedisHealthIndicator } from './redis.health';

@Controller('v3/health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: PrismaHealthIndicator,
    private readonly redis: RedisHealthIndicator,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @Public() // JwtAuthGuard 면제
  @HealthCheck()
  check() {
    return this.health.check([
      () => this.db.pingCheck('database', this.prisma),
      () => this.redis.isHealthy('redis'),
    ]);
  }
}
```

---

#### 4. docker-compose 핵심 서비스 정의

```yaml
# infra/docker-compose.yml
version: "3.9"
services:
  postgres:
    image: postgis/postgis:16-3.4   # PostgreSQL 16 + PostGIS 3.4
    container_name: tmse-postgres
    environment:
      POSTGRES_USER: tmse
      POSTGRES_PASSWORD: tmse_local_pw
      POSTGRES_DB: tmse_dev
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U tmse -d tmse_dev"]
      interval: 5s
      timeout: 3s
      retries: 10

  redis:
    image: redis:7-alpine
    container_name: tmse-redis
    command: ["redis-server", "--appendonly", "yes"]
    ports:
      - "6379:6379"
    volumes:
      - redisdata:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 10

volumes:
  pgdata:
  redisdata:
```

> 로컬 `DATABASE_URL=postgresql://tmse:tmse_local_pw@localhost:5432/tmse_dev?schema=public`. staging/prod는 관리형 PostgreSQL(PITR 백업, TRD §13)·관리형 Redis를 사용하고 compose는 dev 전용이다.

---

#### 5. 마이그레이션 도구 결정과 첫 마이그레이션

**결정: Prisma 채택.** 근거:
- 솔로/소규모에서 스키마 단일 소스(`schema.prisma`)와 타입 안전 클라이언트가 생산성에 유리하다.
- `prisma migrate dev/deploy`로 dev↔staging↔prod 마이그레이션 적용이 일관적이다.
- PostGIS 컬럼(`geography(Point,4326)`)은 Prisma의 `Unsupported("...")` 타입으로 선언하고, 좌표 쿼리는 `$queryRaw`로 처리한다(좌표 테이블은 M2/M5 소유). TypeORM 대비 학습·운영 비용이 낮다.

첫 마이그레이션 절차:

```bash
# 1) PostGIS 확장 활성화 + User 테이블 생성
pnpm --filter backend prisma migrate dev --name init_user_and_postgis
# 2) 생성된 migration.sql 상단에 PostGIS 확장 보장 구문 추가 (수동 1회)
#    CREATE EXTENSION IF NOT EXISTS postgis;
# 3) prisma client 생성
pnpm --filter backend prisma generate
# 4) staging/prod 배포 시
pnpm --filter backend prisma migrate deploy
```

`PrismaService` 골격:

```typescript
// src/common/prisma/prisma.service.ts
import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient
  implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() { await this.$connect(); }
  async onModuleDestroy() { await this.$disconnect(); }
}
```

---

#### 6. 백엔드 모듈/파일 구조 및 Gateway 미들웨어/가드 골격

API Gateway 레이어는 별도 프로세스가 아니라 NestJS 글로벌 가드/인터셉터/필터로 구현한다(모듈러 모놀리식). 핵심 인터페이스 시그니처:

```typescript
// src/common/decorators/public.decorator.ts
import { SetMetadata } from '@nestjs/common';
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

// src/common/decorators/roles.decorator.ts
import { SetMetadata } from '@nestjs/common';
export type AppRole = 'senior' | 'employer' | 'agency_admin' | 'system';
export const ROLES_KEY = 'roles';
export const Roles = (...roles: AppRole[]) => SetMetadata(ROLES_KEY, roles);

// src/common/decorators/current-user.decorator.ts
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
export interface AuthUser { id: string; role: AppRole; }
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser =>
    ctx.switchToHttp().getRequest().user,
);
```

##### 6.1 JwtAuthGuard

```typescript
// src/common/guards/jwt-auth.guard.ts
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthUser } from '../decorators/current-user.decorator';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private reflector: Reflector, private jwt: JwtService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(), ctx.getClass(),
    ]);
    if (isPublic) return true; // /v3/health 등 면제

    const req = ctx.switchToHttp().getRequest();
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) throw new UnauthorizedException('missing token');
    try {
      const payload = await this.jwt.verifyAsync(token);
      req.user = { id: payload.sub, role: payload.role } as AuthUser;
      return true;
    } catch {
      throw new UnauthorizedException('invalid token');
    }
  }
}
```

##### 6.2 RolesGuard (RBAC, TRD §9.2 매트릭스)

```typescript
// src/common/guards/roles.guard.ts
import { CanActivate, ExecutionContext, Injectable, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY, AppRole } from '../decorators/roles.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(), ctx.getClass(),
    ]);
    if (isPublic) return true;

    const required = this.reflector.getAllAndOverride<AppRole[]>(ROLES_KEY, [
      ctx.getHandler(), ctx.getClass(),
    ]);
    if (!required || required.length === 0) return true; // 역할 제한 없음

    const { user } = ctx.switchToHttp().getRequest();
    if (!user || !required.includes(user.role)) {
      throw new ForbiddenException('insufficient role');
    }
    return true;
  }
}
```

##### 6.3 Rate limit

`@nestjs/throttler`의 `ThrottlerModule`을 글로벌 등록(위 `app.module.ts`)하고, 글로벌 가드로 `ThrottlerGuard`를 추가하거나 컨트롤러 단위 `@Throttle()`로 세분한다. M0에서는 기본(분당 100req)만 적용하고, 인증/지급 등 민감 엔드포인트는 소유 마일스톤에서 강화한다.

```typescript
// app.module.ts providers에 추가
import { ThrottlerGuard } from '@nestjs/throttler';
// { provide: APP_GUARD, useClass: ThrottlerGuard },  // 인증 가드보다 먼저 동작하도록 순서 주의
```

##### 6.4 RequestLoggingInterceptor (구조화 로그)

```typescript
// src/common/interceptors/request-logging.interceptor.ts
import { CallHandler, ExecutionContext, Injectable, NestInterceptor, Logger } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { randomUUID } from 'crypto';

@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest();
    const reqId = req.headers['x-request-id'] ?? randomUUID();
    req.requestId = reqId;
    const start = Date.now();
    const { method, url } = req;

    return next.handle().pipe(
      tap({
        next: () => this.log(reqId, method, url, ctx, start),
        error: () => this.log(reqId, method, url, ctx, start),
      }),
    );
  }

  private log(reqId: string, method: string, url: string, ctx: ExecutionContext, start: number) {
    const res = ctx.switchToHttp().getResponse();
    // JSON 구조화 로그 (개인정보 마스킹은 logger redact 옵션으로 처리, TRD §13)
    this.logger.log(JSON.stringify({
      requestId: reqId, method, url,
      statusCode: res.statusCode, durationMs: Date.now() - start,
    }));
  }
}
```

> 운영 로깅은 `nestjs-pino`로 교체해 JSON 라인 로그·`redact`(phone/authorization 마스킹)·OTel trace_id 주입을 일원화하는 것을 권장한다. M0에서는 구조화 형식과 requestId 부여까지만 보장한다.

##### 6.5 AllExceptionsFilter

모든 예외를 일관된 JSON 에러 포맷(`{ statusCode, error, message, requestId, timestamp }`)으로 변환하고 5xx는 error 레벨로 로깅한다. requestId를 응답 헤더에 반영한다.

---

#### 7. OpenTelemetry 초기화 코드 위치

OTel은 다른 모듈보다 먼저 로드되어야 자동 계측이 동작하므로 `instrumentation.ts`를 분리하고 `node --require ./dist/instrumentation.js dist/main.js`(또는 `nest start`의 `-r` 옵션)로 선로드한다.

```typescript
// src/instrumentation.ts  (main.ts보다 먼저 로드)
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { ConsoleSpanExporter } from '@opentelemetry/sdk-trace-node';
import { Resource } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';

const isDev = process.env.NODE_ENV !== 'production';
const sdk = new NodeSDK({
  resource: new Resource({ [ATTR_SERVICE_NAME]: 'tmse-backend' }),
  traceExporter: isDev
    ? new ConsoleSpanExporter()                                   // dev: 콘솔
    : new OTLPTraceExporter({ url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT }), // staging/prod: collector
  instrumentations: [getNodeAutoInstrumentations()], // HTTP/Nest/Prisma/Redis 자동 계측
});
sdk.start();
process.on('SIGTERM', () => sdk.shutdown());
```

> M0에서는 trace 배선과 dev 콘솔 exporter까지만 보장한다. 자동화율/지급률/노쇼율 같은 도메인 메트릭(TRD §5·§11.2)은 M9 관측성 하드닝에서 OTel Metrics로 확장한다.

---

#### 8. .env 변수 목록 (dev / staging / prod 분리)

`.env.example`을 레포에 커밋하고 실제 값은 환경별로 분리한다. CI/CD에서 staging/prod 값은 GitHub Environments Secrets로 주입한다.

| 변수 | dev | staging | prod | 설명 |
|---|---|---|---|---|
| `NODE_ENV` | development | staging | production | 실행 환경 |
| `PORT` | 3000 | 3000 | 3000 | HTTP 포트 |
| `DATABASE_URL` | localhost compose | 관리형 PG | 관리형 PG(PITR) | PostgreSQL+PostGIS 연결 |
| `REDIS_URL` | redis://localhost:6379 | 관리형 Redis | 관리형 Redis | 큐/캐시 |
| `JWT_SECRET` | dev 더미 | Secret | Secret | JWT 서명 키(M1 본격 사용) |
| `JWT_EXPIRES_IN` | 1d | 1h | 1h | 토큰 만료 |
| `THROTTLE_TTL` | 60000 | 60000 | 60000 | Rate limit 윈도(ms) |
| `THROTTLE_LIMIT` | 100 | 100 | 60 | 윈도당 요청 수 |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | (미사용/콘솔) | collector URL | collector URL | OTLP 트레이스 |
| `LOG_LEVEL` | debug | info | info | 로그 레벨 |
| `APP_VERSION` | 3.0.0-dev | 3.0.0 | 3.0.0 | health 응답·로그 |

대시보드(`.env.local.example`): `NEXT_PUBLIC_API_BASE_URL`(백엔드 `/v3` 베이스), `NEXT_PUBLIC_ENV`.
안드로이드: `BuildConfig.API_BASE_URL`을 빌드 타입(`debug`/`release`)·플레이버별로 `build.gradle.kts`에서 주입.

---

#### 9. GitHub Actions 워크플로 단계 예시

```yaml
# .github/workflows/ci.yml
name: ci
on:
  pull_request:
  push:
    branches: [main, develop]

jobs:
  backend:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgis/postgis:16-3.4
        env:
          POSTGRES_USER: tmse
          POSTGRES_PASSWORD: tmse_local_pw
          POSTGRES_DB: tmse_test
        ports: ["5432:5432"]
        options: >-
          --health-cmd "pg_isready -U tmse" --health-interval 5s
          --health-timeout 3s --health-retries 10
      redis:
        image: redis:7-alpine
        ports: ["6379:6379"]
        options: >-
          --health-cmd "redis-cli ping" --health-interval 5s
          --health-timeout 3s --health-retries 10
    env:
      DATABASE_URL: postgresql://tmse:tmse_local_pw@localhost:5432/tmse_test?schema=public
      REDIS_URL: redis://localhost:6379
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter backend prisma generate
      - run: pnpm --filter backend prisma migrate deploy   # 테스트 DB 마이그레이션
      - run: pnpm --filter backend lint
      - run: pnpm --filter backend test                    # 단위 테스트
      - run: pnpm --filter backend build

  dashboard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter dashboard lint
      - run: pnpm --filter dashboard build

  android:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with: { distribution: temurin, java-version: 17 }
      - uses: gradle/actions/setup-gradle@v3
      - run: ./gradlew :app:lintSeniorDebug :app:testSeniorDebugUnitTest assembleSeniorDebug
        working-directory: apps/android
```

> dev/staging/prod 환경 분리는 GitHub Environments(`development`/`staging`/`production`)로 구성하고, 배포 워크플로(별도 `deploy.yml`)에서 환경별 Secrets(`DATABASE_URL`, `JWT_SECRET`, `OTEL_*`)를 주입한다. M0 CI는 lint/test/build까지 책임지고 배포 자동화는 인프라 확정 후 추가한다.

---

#### 10. 클라이언트 골격 상세

##### 10.1 안드로이드 (시니어/구인자, 단일 코드베이스 + 2 플레이버)

- `build.gradle.kts`에 `productFlavors { create("senior"); create("employer") }` + `flavorDimensions += "role"`. 플레이버별 `applicationIdSuffix`, `API_BASE_URL` BuildConfig 주입.
- DI: Hilt(`@HiltAndroidApp`), 네트워크: Retrofit + OkHttp(인증 인터셉터 자리만, 토큰은 M1).
- 네비게이션: Compose Navigation `AppNavHost`에 빈 `HomeScreen`(플레이버별 리소스로 타이틀 분기) 1개 + `/v3/health` 호출 버튼으로 백엔드 연결 확인.
- 접근성 기반(시니어 플레이버): 큰 글씨 기본 스케일·고대비 테마·TalkBack 친화 시맨틱(`contentDescription`)의 토대만 둔다. 본격 음성/큰 카드 UI는 M3/M4 소유.

```kotlin
// core/network/HealthApi.kt
interface HealthApi {
  @GET("v3/health")
  suspend fun health(): Response<HealthDto>
}
```

##### 10.2 Next.js 대시보드

- App Router, `(auth)/login/page.tsx`에 로그인 폼(이메일/휴대폰 + 비밀번호 또는 OTP 자리). M1 연동 전까지 제출은 더미 처리 후 보호 레이아웃으로 이동.
- `(protected)/layout.tsx`에서 토큰 부재 시 `/login` 리다이렉트(서버 컴포넌트 가드 골격).
- `lib/api.ts`에 `NEXT_PUBLIC_API_BASE_URL` 기반 fetch 래퍼, `/v3/health` 핑으로 백엔드 연결 확인 위젯 1개.
- 접근성: 폼 라벨·키보드 포커스 순서·대비 기준(WCAG AA) 준수 토대.

---

#### 11. 외부 의존성 Mock→실연동 전략 (M0 범위)

M0는 실연동을 하지 않는다. 다만 후속 마일스톤이 곧바로 주입 교체할 수 있도록 **provider 인터페이스(Port) 자리**만 만든다. 구체 어댑터는 소유 마일스톤에서 구현한다.

| 의존성 | M0 산출물 | 실연동 마일스톤 |
|---|---|---|
| OTP 발송 | `OtpSenderPort` 인터페이스만(구현 없음) | M1(Mock) → 인증 사업자 계약 후 |
| STT/TTS·NLU | 인터페이스 자리 미정의 가능(생략) | M3 |
| 지도(Naver) | 미정의(생략) | M2 |
| PG/은행 지급 | 미정의(생략) | M6 |

> M0의 유일한 횡단 인프라 격리 원칙: 모든 외부 연동은 NestJS provider 인터페이스 + 환경별 구현 주입(`useClass`/`useFactory`)으로 둔다. 비즈니스 로직이 어댑터 교체에 영향받지 않게 한다.

---

#### 12. 테스트 케이스 (TRD §12 매핑)

| TRD §12 영역 | 케이스 | 기대 결과 |
|---|---|---|
| 보안(권한 분리) | 무토큰으로 보호 라우트(M1 더미 라우트) 호출 | 401 Unauthorized |
| 보안(권한 분리) | 잘못된/만료 JWT로 호출 | 401, `invalid token` |
| 보안(권한 분리) | 역할 불일치 토큰으로 `@Roles` 라우트 호출 | 403 Forbidden |
| 보안(권한 분리) | `@Public()` 라우트(`/v3/health`) 무토큰 호출 | 200 |
| 보안(감사 로그) | 모든 요청에 requestId 부여·구조화 로그 출력 | 로그에 `requestId/method/url/statusCode/durationMs` 포함 |
| 인프라(헬스) | DB 정상 시 `/v3/health` | 200, `database.status=up` |
| 인프라(헬스) | DB 중단(컨테이너 stop) 시 `/v3/health` | 503, `error.database.status=down` |
| 인프라(헬스) | Redis 중단 시 `/v3/health` | 503, `error.redis.status=down` |
| 인프라(Rate limit) | 윈도당 한계 초과 연속 호출 | 429 Too Many Requests |
| 인프라(마이그레이션) | clean DB에 `migrate deploy` | `users` 테이블·`postgis` 확장 생성 확인 |
| 관측성 | 요청 1건 처리 | dev 콘솔에 span 출력(HTTP/Prisma) |

> M0 단위 테스트 최소선: `JwtAuthGuard`(공개/유효/무효/만료), `RolesGuard`(허용/거부/제한없음), 헬스 인디케이터 상태 매핑. 앱/대시보드는 `/v3/health` 연결을 수동·계측 확인.

---

#### 13. 완료 기준 (DoD) 체크리스트

기존 M0 체크리스트(보존)에 구현 가능 수준의 검증 항목을 더한다.

- [ ] 모노레포 구조 확정 (pnpm workspace + Turborepo, `apps/backend|dashboard|android`)
- [ ] NestJS 부트스트랩 + 도메인 모듈 12개 빈 골격 생성 및 `AppModule` 등록
- [ ] `docker compose up`으로 PostgreSQL+PostGIS·Redis 기동, 헬스체크 통과
- [ ] Prisma 도입 + `User` 테이블·`postgis` 확장 첫 마이그레이션 적용 성공
- [ ] API Gateway 레이어: `JwtAuthGuard`·`RolesGuard`·Rate limit·`RequestLoggingInterceptor`·`AllExceptionsFilter` 글로벌 등록
- [ ] OpenTelemetry `instrumentation.ts` 선로드, dev 콘솔 span 출력 확인
- [ ] `GET /v3/health` 200(정상)·503(DB/Redis 다운) 동작, 인증 면제 확인
- [ ] 안드로이드 2 플레이버(senior/employer) Compose 네비 골격, `/v3/health` 호출 성공
- [ ] Next.js 대시보드 부트스트랩 + 로그인 화면 + 보호 레이아웃 골격
- [ ] CI(lint/test/build) PR에서 통과, dev/staging/prod 환경 변수 분리(`.env.example`·GitHub Environments)
- [ ] 관련 API가 인증·RBAC·구조화 로그를 통과한다(DoD 공통)
- [ ] 핵심 가드 단위 테스트 존재(DoD 공통)
- [ ] 외부 의존성은 인터페이스 뒤에 둘 자리가 확보됨(DoD 공통)
- [ ] 데모 산출물이 staging에서 동작한다(DoD 공통)

### M1 — 인증·프로필·역할 (Auth/Identity)

**목표**: 휴대폰 인증으로 시니어/구인자/기관 계정이 생성되고 역할별 접근이 분리된다. OTP→JWT 발급, RBAC 가드, 시니어·구인자 프로필 저장, 지급 계좌 토큰화 저장까지 한 줄기로 동작한다.

이 마일스톤은 핵심 줄기(Job→Match→…→Payout) 전체가 의존하는 **신원·권한 기반**이다. 모든 후속 엔드포인트의 `@Roles()` 가드와 `req.user` 컨텍스트가 여기서 정의된다.

#### 선행 조건(의존성)

- **의존**: M0 (NestJS 부트스트랩, PostgreSQL+PostGIS/Redis 도커, 마이그레이션 도구, API Gateway 인증 미들웨어 골격, 구조화 로그, OpenTelemetry 배선).
- **소유 테이블**: `User`, `SeniorProfile`, `EmployerProfile`, `Agency`.
- **참조만 (타 마일스톤 소유, 재정의 금지)**: `B2GProgram`(M2 이후), `Job`/`EmployerProfile.default_site`의 PostGIS 인덱스 정책(M2와 좌표 컬럼 인덱스 합의), `AuditEvent`(M9에서 전 구간 확장, M1은 인증·프로필 변경 이벤트만 기록).
- **외부 의존성**: 휴대폰 본인인증 OTP 발송(= **Mock 어댑터로 시작**, 인증 사업자 계약 후 실연동 — 전략표 §5), 지급 계좌 토큰화 PG/뱅킹 토큰 발급(= **Mock 어댑터**, 전자금융 검토 후 실연동).

#### 데모 산출물

3개 역할(senior/employer/agency_admin) 계정의 OTP 인증 → JWT 발급 → 로그인 → 프로필 저장 데모. 시니어 앱에서 본인인증 후 선호 시간/회피 작업/통근/접근성/글꼴배율/TTS 설정이 저장되고, 구인자 앱에서 사업자 정보·기본 작업지 핀이 저장된다. 권한 분리(시니어가 기관 전용 엔드포인트 호출 시 403) 데모.

---

#### 1. 상세 작업 분해

1. **마이그레이션**: `User` → `SeniorProfile`, `EmployerProfile`, `Agency` 순서로 4개 테이블 생성(DDL은 §3). `User.role`은 enum, `User.phone`은 UNIQUE.
2. **OTP 발송 포트 정의**: `OtpSender` 인터페이스 + `MockOtpSender`(개발/테스트, 고정 코드 `000000` 또는 로그 출력) 구현. 실연동 어댑터는 동일 인터페이스로 후속 교체.
3. **OTP 저장소**: Redis에 `otp:{phone}` 키로 `{codeHash, attempts, expiresAt, requestId}` 저장(TTL 180초). 코드 평문 비저장(해시만). 재시도/재발송 카운터 관리.
4. **`POST /v3/auth/otp`**: 휴대폰 번호 정규화(E.164/국내 `01X`) → 레이트리밋(번호당 분당 N회) → OTP 생성·해시·저장 → `OtpSender.send()` 호출 → `requestId` 반환.
5. **`POST /v3/auth/verify`**: `requestId`+`code` 검증 → 실패 시 `attempts` 증가(최대 5회 후 잠금) → 성공 시 `User` 조회/생성(신규면 `auth_status=pending_profile`) → JWT(access+refresh) 발급. 신규 가입은 `role`을 요청 바디 또는 클라이언트 플레이버로 결정.
6. **JWT 모듈**: access 토큰(15분, 클레임 `sub/role/auth_status`), refresh 토큰(14일, 회전). `JwtStrategy`(passport-jwt)로 검증 → `req.user` 주입.
7. **RBAC 가드**: `@Roles(...)` 데코레이터 + `RolesGuard`. 토큰 클레임 `role`을 허용 역할 집합과 대조. `system` 역할은 내부 서비스 토큰(외부 발급 불가).
8. **`GET /v3/me`**: 역할에 따라 `User`+(SeniorProfile|EmployerProfile|Agency) 조인 응답.
9. **`PUT /v3/me/senior-profile`**: senior 전용. 선호 시간/회피 작업/통근/접근성/글꼴배율/TTS 저장. 첫 저장 완료 시 `User.auth_status=active`.
10. **`PUT /v3/me/employer-profile`**: employer 전용. 사업자명(필수)·사업자등록번호·업종·기본 작업지 좌표·지급 방식 upsert. `auth_status=pending` 이면 `verified` 로 전이. 계좌 원문 없음(PII 비저장).
11. **`PUT /v3/me/payout-account`**: senior 전용. 계좌 원문(은행코드/계좌/예금주)을 토큰화 포트로 전달 → **토큰 참조(`payout_account_ref`)만 저장**, 원문 비저장.
11. **AuditEvent 기록**: 가입(verify 성공), 프로필 변경, 지급 계좌 등록을 감사 이벤트로 남김(payload는 PII 마스킹/해시).
12. **테스트**: 권한 분리·토큰 만료·OTP 재시도 단위/통합 테스트(§9).
13. **클라이언트**: 시니어 앱 본인인증·프로필 화면, 구인자 앱 본인인증·사업자 정보·작업지 핀 화면(§7).

---

#### 2. RBAC 매트릭스 (TRD §9.2 매핑)

역할 4종: `senior` | `employer` | `agency_admin` | `system`. (TRD §6의 `User.role`은 3종을 명시하나, TRD §9.2가 `System`을 별도 역할로 규정하므로 클레임 enum은 4종으로 둔다. `system`은 외부 발급 불가한 내부 서비스 토큰 전용.)

| 엔드포인트 | senior | employer | agency_admin | system |
|---|---|---|---|---|
| `POST /v3/auth/otp` | 공개 | 공개 | 공개 | — |
| `POST /v3/auth/verify` | 공개 | 공개 | 공개 | — |
| `GET /v3/me` | O(본인) | O(본인) | O(본인) | — |
| `PUT /v3/me/senior-profile` | O(본인) | X(403) | X(403) | — |
| `PUT /v3/me/employer-profile` | X(403) | O(본인) | X(403) | — |
| `PUT /v3/me/payout-account` | O(본인) | X(403) | X(403) | — |

> 본인 스코프 규칙: `/v3/me/*`는 항상 `req.user.sub` 기준으로만 동작한다(타인 user_id 지정 불가). `agency_admin`은 M1에서 자신의 `Agency` 정보만 조회하며, 사업별 집계 조회는 M8에서 추가된다. `system`은 M1 엔드포인트의 외부 호출 주체가 아니다(자동 이벤트·감사 기록 주체로만 사용).

---

#### 3. 데이터 스키마 (이 마일스톤 소유 테이블 DDL)

TRD §6 논리 모델을 PostgreSQL DDL로 매핑. 좌표는 PostGIS `geography(Point,4326)`로 저장하되, 논리 모델의 `_lat/_lng`와 1:1 대응한다.

```sql
-- enum 타입
CREATE TYPE user_role AS ENUM ('senior', 'employer', 'agency_admin', 'system');
CREATE TYPE auth_status AS ENUM ('pending_profile', 'active', 'suspended');
CREATE TYPE agency_type AS ENUM ('local_gov', 'center', 'nh', 'welfare_org');
CREATE TYPE payout_method AS ENUM ('bank_transfer', 'prepaid', 'agency_settle');

-- User (소유)
CREATE TABLE "user" (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role          user_role   NOT NULL,
  name          VARCHAR(60),
  phone         VARCHAR(20)  NOT NULL,
  birth_year    SMALLINT     CHECK (birth_year BETWEEN 1900 AND 2025),
  auth_status   auth_status  NOT NULL DEFAULT 'pending_profile',
  agency_id     UUID         REFERENCES agency(id),   -- agency_admin 소속(nullable)
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_user_phone ON "user"(phone);
CREATE INDEX idx_user_role ON "user"(role);

-- Agency (소유)
CREATE TABLE agency (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          VARCHAR(120) NOT NULL,
  type          agency_type  NOT NULL,
  region_code   VARCHAR(20)  NOT NULL,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_agency_region ON agency(region_code);

-- SeniorProfile (소유) — user_id PK(1:1)
CREATE TABLE senior_profile (
  user_id                UUID PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  home_loc               geography(Point, 4326),          -- home_lat/home_lng
  preferred_time_windows JSONB  NOT NULL DEFAULT '[]',     -- [{day,from,to}]
  avoid_work_types       TEXT[] NOT NULL DEFAULT '{}',     -- ['heavy_lift','climb']
  mobility_preference    VARCHAR(20) NOT NULL DEFAULT 'pickup_ok', -- walk|pickup_required|pickup_ok
  accessibility_needs    JSONB  NOT NULL DEFAULT '{}',     -- {large_touch,high_contrast,talkback}
  welfare_flags          JSONB  NOT NULL DEFAULT '{}',     -- 자가입력 플래그(최소화)
  payout_account_ref     VARCHAR(128),                     -- 토큰 참조(원문 비저장)
  tts_enabled            BOOLEAN NOT NULL DEFAULT true,
  font_scale             NUMERIC(3,1) NOT NULL DEFAULT 1.0 CHECK (font_scale BETWEEN 1.0 AND 2.0),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_senior_home_gist ON senior_profile USING GIST (home_loc);

-- EmployerProfile (소유) — user_id PK(1:1)
CREATE TABLE employer_profile (
  user_id           UUID PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  business_name     VARCHAR(120) NOT NULL,
  business_reg_no   VARCHAR(20),                            -- 사업자등록번호(없을 수 있음)
  biz_type          VARCHAR(40),                            -- 과수원/소상공인 등
  default_site_loc  geography(Point, 4326),                 -- default_site_lat/lng
  payout_method     payout_method NOT NULL DEFAULT 'bank_transfer',
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_employer_site_gist ON employer_profile USING GIST (default_site_loc);
CREATE UNIQUE INDEX uq_employer_reg_no ON employer_profile(business_reg_no) WHERE business_reg_no IS NOT NULL;
```

> 설계 노트: `User`와 프로필은 1:1(`user_id` PK). 역할별 프로필 테이블을 분리해 senior/employer 필드 혼재를 막는다. `payout_account_ref`만 저장하여 TRD §9.1 "계좌정보 직접 비저장·토큰화" 원칙을 만족한다. `welfare_flags`는 자가 입력 플래그·위험 상태 중심 최소화.

---

#### 4. API 명세 (소유 엔드포인트)

##### 4.1 `POST /v3/auth/otp` — 휴대폰 인증 요청 (공개)

```jsonc
// 요청
{ "phone": "010-1234-5678", "role": "senior" }   // role: 신규 가입 시 부여될 역할(선택)
```
```jsonc
// 200 OK
{ "requestId": "otp_8f2c...", "expiresInSec": 180, "channel": "sms" }
```
- 허용 역할: 공개. 상태코드: `200`(발송), `400`(번호 형식 오류), `429`(레이트리밋 초과).

##### 4.2 `POST /v3/auth/verify` — 인증 확인 (공개)

```jsonc
// 요청
{ "requestId": "otp_8f2c...", "code": "000000" }
```
```jsonc
// 200 OK
{
  "accessToken": "eyJhbGciOi...",
  "refreshToken": "eyJhbGciOi...",
  "tokenType": "Bearer",
  "expiresInSec": 900,
  "user": { "id": "u_...", "role": "senior", "authStatus": "pending_profile" },
  "isNewUser": true
}
```
- 허용 역할: 공개. 상태코드: `200`(성공), `400`(코드 불일치), `410`(만료), `423`(시도 초과 잠금), `404`(requestId 없음).

##### 4.3 `GET /v3/me` — 내 정보 조회

```jsonc
// 200 OK (senior 예시)
{
  "id": "u_...", "role": "senior", "name": "김순자", "authStatus": "active",
  "seniorProfile": {
    "preferredTimeWindows": [{ "day": "mon", "from": "08:00", "to": "12:00" }],
    "avoidWorkTypes": ["heavy_lift"],
    "mobilityPreference": "pickup_required",
    "accessibilityNeeds": { "highContrast": true, "talkback": true },
    "fontScale": 1.6, "ttsEnabled": true,
    "payoutAccountRegistered": true
  }
}
```
- 허용 역할: senior/employer/agency_admin(본인). 상태코드: `200`, `401`(토큰 없음/무효), `403`.

##### 4.4 `PUT /v3/me/senior-profile` — 작업 선호·회피·통근·접근성 설정

```jsonc
// 요청
{
  "homeLat": 36.123, "homeLng": 127.456,
  "preferredTimeWindows": [{ "day": "tue", "from": "08:00", "to": "12:00" }],
  "avoidWorkTypes": ["heavy_lift", "climb"],
  "mobilityPreference": "pickup_required",
  "accessibilityNeeds": { "largeTouch": true, "highContrast": true, "talkback": true },
  "fontScale": 1.6, "ttsEnabled": true
}
```
```jsonc
// 200 OK
{ "updated": true, "authStatus": "active" }
```
- 허용 역할: **senior 전용**. 상태코드: `200`, `400`(검증 실패: fontScale 범위/좌표/enum), `401`, `403`(employer·agency_admin).

##### 4.5 `PUT /v3/me/employer-profile` — 구인자 사업자 정보 upsert

```jsonc
// 요청 (DTO: update-employer-profile.dto.ts)
{
  "businessName": "홍길동 농장",          // 필수, @IsString @IsNotEmpty @MaxLength(120)
  "businessRegNo": "123-45-67890",        // 선택, @IsOptional @IsString @MaxLength(20)
  "bizType": "과수원",                    // 선택, @IsOptional @IsString @MaxLength(40)
  "defaultSiteLat": 36.123,              // 선택, @IsOptional @IsLatitude
  "defaultSiteLng": 127.456,             // 선택, @IsOptional @IsLongitude
  "payoutMethod": "bank_transfer"        // 선택, @IsOptional @IsIn(['bank_transfer','prepaid','agency_settle'])
}
```
```jsonc
// 200 OK
{ "updated": true, "authStatus": "verified" }
```
- **위치**: `me.controller.ts`. `@Put('employer-profile')` `@Roles('employer')`. `CurrentUser.id` 본인 스코프. `ProfileService.upsertEmployerProfile(user.id, dto)` 위임.
- **허용 역할**: **employer 전용**. 상태코드: `200`, `400`(검증 실패: businessName 누락/좌표 무효/payoutMethod 범위 외), `401`, `403`(senior·agency_admin).
- **upsert 규약**: `prisma.employerProfile.upsert({ where:{userId}, create:data, update:updateData })`. `undefined` 필드는 update payload 에서 스킵. `auth_status=pending` → `verified` 전이. 감사 이벤트 `me.employer_profile.updated` 기록.

##### 4.6 `PUT /v3/me/payout-account` — 지급 계좌 토큰 등록

```jsonc
// 요청 (원문은 서버가 토큰화 후 폐기, 저장하지 않음)
{ "bankCode": "004", "accountNo": "1002xxxxxxxx", "holderName": "김순자" }
```
```jsonc
// 200 OK
{ "registered": true, "accountRefMasked": "****3456", "tokenRef": "pa_tok_9a..." }
```
- 허용 역할: **senior 전용**. 상태코드: `200`, `400`(계좌 형식/예금주 검증 실패), `401`, `403`, `502`(토큰화 PG 오류).

---

#### 5. 백엔드 모듈/파일 구조 (NestJS)

```text
src/auth-identity/
  auth.controller.ts          # /v3/auth/otp, /v3/auth/verify
  me.controller.ts            # /v3/me, /v3/me/senior-profile, /v3/me/employer-profile, /v3/me/payout-account
  auth.service.ts             # OTP 발급/검증, JWT 발급/회전
  profile.service.ts          # senior/employer 프로필 upsert, auth_status 전이
  payout-account.service.ts   # 토큰화 포트 호출, ref 저장
  guards/
    jwt-auth.guard.ts
    roles.guard.ts            # @Roles() 대조
  decorators/roles.decorator.ts
  strategies/jwt.strategy.ts
  dto/
    request-otp.dto.ts  verify-otp.dto.ts
    update-senior-profile.dto.ts  update-employer-profile.dto.ts  update-payout-account.dto.ts
  entities/
    user.entity.ts  agency.entity.ts
    senior-profile.entity.ts  employer-profile.entity.ts
  ports/
    otp-sender.port.ts        # OtpSender 인터페이스
    payout-tokenizer.port.ts  # PayoutTokenizer 인터페이스
  adapters/
    mock-otp-sender.ts        # MockOtpSender
    mock-payout-tokenizer.ts
  otp-store.ts                # Redis OTP 저장소
  auth-identity.module.ts
```

핵심 인터페이스 시그니처(TypeScript):

```ts
// ports/otp-sender.port.ts
export interface OtpSendResult { requestId: string; expiresInSec: number; channel: 'sms' | 'mock'; }
export interface OtpSender {
  send(phone: string, code: string): Promise<OtpSendResult>;
}
export const OTP_SENDER = Symbol('OTP_SENDER'); // DI 토큰

// adapters/mock-otp-sender.ts
@Injectable()
export class MockOtpSender implements OtpSender {
  async send(phone: string, code: string): Promise<OtpSendResult> {
    // 개발: 코드를 로그로만 출력, 실제 발송 없음. 테스트 고정코드 '000000'
    return { requestId: `otp_${randomUUID()}`, expiresInSec: 180, channel: 'mock' };
  }
}

// ports/payout-tokenizer.port.ts — 계좌 원문→토큰, 원문 비저장
export interface PayoutTokenizeInput { bankCode: string; accountNo: string; holderName: string; }
export interface PayoutTokenizeResult { tokenRef: string; maskedTail: string; }
export interface PayoutTokenizer {
  tokenize(input: PayoutTokenizeInput): Promise<PayoutTokenizeResult>;
}
export const PAYOUT_TOKENIZER = Symbol('PAYOUT_TOKENIZER');

// JWT 클레임
export interface JwtClaims {
  sub: string;                 // user id
  role: 'senior' | 'employer' | 'agency_admin' | 'system';
  authStatus: 'pending_profile' | 'active' | 'suspended';
  iat: number; exp: number;
}

// decorators/roles.decorator.ts
export const Roles = (...roles: JwtClaims['role'][]) => SetMetadata('roles', roles);
```

> 모든 외부 연동(OTP 발송, 계좌 토큰화)은 **Port 인터페이스 + DI 토큰**으로 주입한다(전략 §5 원칙). 환경별 모듈에서 `{ provide: OTP_SENDER, useClass: MockOtpSender }` ↔ 실연동 어댑터를 교체해도 service 로직은 불변.

---

#### 6. 핵심 로직/알고리즘

##### 6.1 OTP 발급 (`auth.service.requestOtp`)

```ts
async requestOtp(phone: string, role?: UserRole): Promise<OtpSendResult> {
  const e164 = normalizePhone(phone);                 // 01X → 정규화, 형식 오류 시 400
  await this.rateLimiter.assert(`otp:rl:${e164}`, { perMinute: 3, perDay: 10 }); // 초과 429
  const code = genNumericCode(6);                      // 000000~999999
  const requestId = `otp_${randomUUID()}`;
  await this.otpStore.set(requestId, {
    phone: e164, codeHash: await bcrypt.hash(code, 8), // 평문 비저장
    attempts: 0, role, expiresAt: Date.now() + 180_000,
  }, /* ttlSec */ 180);
  return this.otpSender.send(e164, code);              // Mock: 로그만
}
```

##### 6.2 OTP 검증 + JWT 발급 (`auth.service.verifyOtp`)

```ts
async verifyOtp(requestId: string, code: string): Promise<VerifyResult> {
  const rec = await this.otpStore.get(requestId);
  if (!rec) throw new NotFoundException();             // 404
  if (Date.now() > rec.expiresAt) { await this.otpStore.del(requestId); throw new GoneException(); } // 410
  if (rec.attempts >= 5) throw new LockedException();  // 423
  const ok = await bcrypt.compare(code, rec.codeHash);
  if (!ok) { await this.otpStore.incrAttempts(requestId); throw new BadRequestException('code_mismatch'); } // 400
  await this.otpStore.del(requestId);                  // 1회용 소비

  let user = await this.users.findByPhone(rec.phone);
  const isNewUser = !user;
  if (!user) user = await this.users.create({ phone: rec.phone, role: rec.role ?? 'senior',
                                              authStatus: 'pending_profile' });
  const tokens = this.issueTokens(user);               // access 15m + refresh 14d(회전)
  await this.audit.record('auth.verify.success', 'user', user.id, { isNewUser });
  return { ...tokens, user, isNewUser };
}

private issueTokens(u: User) {
  const claims: Partial<JwtClaims> = { sub: u.id, role: u.role, authStatus: u.authStatus };
  return {
    accessToken: this.jwt.sign(claims, { expiresIn: '15m' }),
    refreshToken: this.jwt.sign({ sub: u.id, typ: 'refresh' }, { expiresIn: '14d' }),
    tokenType: 'Bearer', expiresInSec: 900,
  };
}
```

##### 6.3 RBAC 가드 (`RolesGuard`)

```ts
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(ctx: ExecutionContext): boolean {
    const allowed = this.reflector.getAllAndOverride<UserRole[]>('roles',
      [ctx.getHandler(), ctx.getClass()]);
    if (!allowed?.length) return true;                 // @Roles 없으면 인증만 요구
    const { user } = ctx.switchToHttp().getRequest();  // JwtStrategy가 주입
    if (!user) throw new UnauthorizedException();       // 401
    if (!allowed.includes(user.role)) throw new ForbiddenException(); // 403
    return true;
  }
}
// 사용: @Roles('senior') PUT /v3/me/senior-profile
```

##### 6.4 지급 계좌 토큰화 (`payout-account.service.register`)

```ts
async register(userId: string, input: PayoutTokenizeInput): Promise<RegisterResult> {
  assertValidAccount(input);                           // 형식 검증, 실패 400
  const { tokenRef, maskedTail } = await this.tokenizer.tokenize(input); // 원문→토큰(외부), 502 가능
  // 원문(accountNo/holderName)은 절대 DB 저장하지 않음 — tokenRef만 저장
  await this.seniorProfiles.update(userId, { payoutAccountRef: tokenRef });
  await this.audit.record('me.payout_account.registered', 'user', userId,
    { maskedTail });                                   // payload에 원문 없음
  return { registered: true, accountRefMasked: `****${maskedTail}`, tokenRef };
}
```

##### 6.5 프로필 저장 + 상태 전이 (`profile.service.upsertSeniorProfile`)

```ts
async upsertSeniorProfile(userId: string, dto: UpdateSeniorProfileDto) {
  const loc = (dto.homeLat && dto.homeLng) ? toGeography(dto.homeLng, dto.homeLat) : undefined;
  await this.seniorProfiles.upsert(userId, { ...dto, homeLoc: loc });
  const user = await this.users.findById(userId);
  if (user.authStatus === 'pending_profile')           // 첫 프로필 완료 → active
    await this.users.update(userId, { authStatus: 'active' });
  await this.audit.record('me.senior_profile.updated', 'user', userId, maskPII(dto));
  return { updated: true, authStatus: 'active' };
}
```

##### 6.6 구인자 프로필 저장 + 상태 전이 (`profile.service.upsertEmployerProfile`)

```ts
async upsertEmployerProfile(userId: string, dto: UpdateEmployerProfileDto) {
  const loc = (dto.defaultSiteLat && dto.defaultSiteLng)
    ? toGeography(dto.defaultSiteLng, dto.defaultSiteLat) : undefined;
  // undefined 필드는 update payload 에서 스킵 — 기존 값 보존
  const updateData = Object.fromEntries(
    Object.entries({ ...dto, defaultSiteLoc: loc })
      .filter(([, v]) => v !== undefined)
  );
  const data: Prisma.EmployerProfileUncheckedCreateInput = { userId, ...updateData };
  await this.prisma.employerProfile.upsert({ where: { userId }, create: data, update: updateData });
  const user = await this.users.findById(userId);
  if (user.authStatus === 'pending')                   // 첫 프로필 완료 → verified
    await this.users.update(userId, { authStatus: 'verified' });
  await this.audit.record('me.employer_profile.updated', 'user', userId,
    { fields: Object.keys(updateData) }, userId);
  return { updated: true, authStatus: user.authStatus === 'pending' ? 'verified' : user.authStatus };
}
```

---

#### 7. 클라이언트 화면·컴포넌트 상세

##### 7.1 시니어 앱 (Kotlin + Jetpack Compose)

| 화면 | 컴포넌트 | 접근성 요구 |
|---|---|---|
| 본인인증-전화번호 | `PhoneInputScreen`: 큰 숫자 키패드, 단일 입력 필드, 대형 "인증번호 받기" 버튼 | 글꼴 배율 연동, TalkBack 라벨, 최소 48dp 터치 영역 |
| 본인인증-코드입력 | `OtpVerifyScreen`: 6자리 큰 칸, 재발송 타이머, 음성 안내(TTS) | 자동 포커스, 햅틱, 고대비, 남은 시간 음성 |
| 프로필 설정 | `SeniorProfileScreen`: 선호 시간(요일·오전/오후 큰 토글), 회피 작업(픽토그램 체크), 통근(`도보`/`픽업 필요`/`픽업 가능` 큰 라디오), 접근성(고대비·큰 글씨·TalkBack 스위치), 글꼴 배율 슬라이더(1.0~2.0), TTS on/off | 모든 옵션 픽토그램+텍스트 병기, TTS 미리듣기, 200% 글꼴에서 레이아웃 깨지지 않음 |
| 지급 계좌 등록 | `PayoutAccountScreen`: 은행 선택(큰 그리드), 계좌번호, 예금주. 저장 후 마스킹(`****3456`) 표시 | 원문 화면 잔류 최소화, 저장 성공 음성 피드백 |

##### 7.2 구인자 앱 (Kotlin + Jetpack Compose)

| 화면 | 컴포넌트 |
|---|---|
| 본인인증 | `EmployerOtpScreen`(시니어와 공유 가능한 OTP 컴포넌트, 표준 글꼴) |
| 사업자 정보 | `BusinessProfileScreen`: 사업자명, 사업자등록번호(선택), 업종, 지급 방식(`bank_transfer`/`prepaid`/`agency_settle`) |
| 기본 작업지 핀 | `DefaultSitePinScreen`: Naver Map에서 기본 작업지 좌표 핀 등록(M2 공고 등록 시 기본값으로 재사용) |

> 접근성은 시니어 앱이 핵심(FR-S-10). TRD §12 접근성 영역(TalkBack/200% 글꼴/고대비/큰 터치)을 프로필 화면에서 1차 검증한다.

---

#### 8. 외부 의존성 Mock→실연동 전략

| 의존성 | MVP 시작 | 실연동 전환 조건 | 격리 |
|---|---|---|---|
| 본인인증 OTP 발송 | `MockOtpSender`(로그/고정코드) | 인증 사업자 계약 후 | `OtpSender` 포트 교체 |
| 지급 계좌 토큰화 | `MockPayoutTokenizer`(임의 tokenRef) | 전자금융 규제 검토(이슈 #2)·PG 계약 후 | `PayoutTokenizer` 포트 교체 |

전환 시 `auth-identity.module.ts`의 provider 바인딩만 변경하며 controller/service는 불변.

---

#### 9. 테스트 케이스 (TRD §12 매핑)

TRD §12 **보안(권한 분리·계좌 토큰화)** 영역에 매핑.

| # | 영역 | 케이스 | 기대 |
|---|---|---|---|
| T1 | 권한 분리 | senior 토큰으로 `PUT /v3/me/senior-profile` | 200 |
| T2 | 권한 분리 | employer 토큰으로 `PUT /v3/me/senior-profile` | 403 |
| T2b | 권한 분리 | employer 토큰으로 `PUT /v3/me/employer-profile` (businessName 포함) | 200 |
| T2c | 권한 분리 | senior 토큰으로 `PUT /v3/me/employer-profile` | 403 |
| T2d | 상태 전이 | pending employer 첫 employer-profile 저장 | `auth_status`: pending→verified |
| T3 | 권한 분리 | agency_admin 토큰으로 `PUT /v3/me/payout-account` | 403 |
| T4 | 권한 분리 | 토큰 없이 `GET /v3/me` | 401 |
| T5 | 토큰 만료 | exp 지난 access 토큰으로 `GET /v3/me` | 401 |
| T6 | 토큰 위변조 | 서명 불일치 토큰 | 401 |
| T7 | OTP 재시도 | 잘못된 코드 5회 입력 | 5회째 400 후 6회째 423(잠금) |
| T8 | OTP 만료 | 180초 경과 후 verify | 410 |
| T9 | OTP 1회용 | 성공한 requestId 재사용 | 404 |
| T10 | OTP 레이트리밋 | 분당 4회 otp 요청 | 4회째 429 |
| T11 | 계좌 토큰화 | payout-account 등록 후 DB 검사 | `payout_account_ref`만 존재, 원문 컬럼 없음 |
| T12 | 감사 로그 | verify 성공/프로필 변경/계좌 등록 | `AuditEvent` 3건 기록, payload PII 마스킹 |
| T13 | 상태 전이 | 신규 가입 후 첫 프로필 저장 | `auth_status`: pending_profile→active |
| T14 | 검증 | fontScale 2.5 입력 | 400(CHECK 범위) |

> 단위 테스트 필수: OTP 해시 검증, JWT 클레임 발급, RolesGuard 분기, 계좌 원문 비저장. 통합 테스트: T1~T13 e2e.

---

#### 10. 완료 기준 (DoD) 체크리스트

- [ ] `User`/`SeniorProfile`/`EmployerProfile`/`Agency` 마이그레이션 적용 및 인덱스(GiST 포함) 생성
- [ ] `POST /v3/auth/otp`·`/verify`가 `OtpSender`(Mock) 뒤에서 동작, OTP는 해시·1회용·만료·재시도 잠금 적용
- [ ] JWT access/refresh 발급·검증, 클레임 `role`(senior/employer/agency_admin/system) 포함
- [ ] `RolesGuard`가 §2 매트릭스대로 401/403 분기(T1~T6 통과)
- [ ] `GET /v3/me`·`PUT /v3/me/senior-profile`·`PUT /v3/me/employer-profile`·`PUT /v3/me/payout-account` 동작, senior-profile 6필드(선호시간/회피작업/통근/접근성/글꼴배율/TTS) 저장, employer-profile upsert(businessName 필수·좌표·payoutMethod) + pending→verified 전이
- [ ] 지급 계좌가 토큰 참조만 저장되고 원문 비저장(T11 통과)
- [ ] 가입·프로필 변경·계좌 등록이 `AuditEvent`에 PII 마스킹으로 기록(T12)
- [ ] 외부 의존성(OTP·토큰화)이 Port 뒤 Mock으로 동작, provider 교체로 실연동 가능
- [ ] 시니어 앱 본인인증→프로필 저장, 구인자 앱 사업자정보→작업지 핀 저장 데모(staging)
- [ ] 핵심 도메인 룰(OTP 검증·RBAC·토큰화·상태전이) 단위 테스트 + T1~T14 통과
- [ ] 접근성(200% 글꼴/고대비/TalkBack/큰 터치) 프로필 화면 1차 검증

### M2 — 공고 등록 (Job, 구인자 앱)

**목표**: 구인자가 1분 안에 아이콘 기반 공고를 등록하고, 시스템이 작업 위치·작업 강도·통근 조건을 구조화해 저장한다. 등록 즉시 `status=open` 공고가 생성되어 M4 매칭 엔진의 입력이 된다.

**선행 조건(의존성)**: M1 (인증·프로필·역할). 특히 `EmployerProfile`(M1 소유)이 존재해야 공고 작성자가 식별된다. `B2GProgram`은 본 마일스톤에서 신규 소유하되, 프로그램 연결은 선택이다(미연결 공고 = 민간 구인자 공고).

**데모 산출물**: 구인자 앱에서 아이콘 그리드로 작업유형·강도·날짜·인원·일당·픽업을 선택 → `POST /v3/jobs` → DB 저장(PostGIS 좌표 포함) → `GET /v3/jobs/{id}` 조회 → `POST /v3/jobs/{id}/close`로 종료. 등록 소요 시간 1분 이내 계측.

**소유 범위 명시**
- 소유 테이블: `Job`, `B2GProgram`.
- 참조만(타 마일스톤 소유): `EmployerProfile`·`Agency`(M1), `Application`·`MatchRecommendation`(M4).
- 소유 엔드포인트: `POST /v3/jobs`, `GET /v3/jobs/{id}`, `POST /v3/jobs/{id}/close`.
- 비소유(타 마일스톤): `GET /v3/jobs/{id}/recommendations`(M4), `POST /v3/jobs/{id}/apply`(M4).

**FR 커버**: FR-E-01(아이콘 1분 공고), FR-E-02(작업 위치 핀), FR-E-03(작업 강도·자세·짐 무게), FR-E-04(픽업 여부·집결지), FR-E-08(반복 공고 재등록, 우선순위 S).

---

#### 1. 상세 작업 분해

1. **마이그레이션 작성**: `B2GProgram` → `Job` 순서로 마이그레이션 추가(데이터 모델 구축 순서 §4의 1~2단계). PostGIS extension(`CREATE EXTENSION IF NOT EXISTS postgis`)은 M0에서 활성화되었다고 가정하고 없으면 본 마일스톤에서 보장.
2. **좌표 컬럼 설계**: 작업지(`site_geog`)와 집결지(`pickup_geog`)를 `geography(Point,4326)`로 저장하고, 거리·지오펜스 쿼리 대상이므로 `GiST` 인덱스를 함께 생성. `*_lat/_lng`는 클라이언트 입출력 편의용 보조 컬럼으로 유지(단일 진실원천은 `*_geog`).
3. **enum/태그 구조 확정**: 작업유형(`work_type`)·작업강도(`intensity`)·작업자세(`posture`)·짐무게(`load_weight`)·접근성 태그(`accessibility_tags`)를 DB enum + JSONB 혼합으로 정의.
4. **JobModule 골격**: controller/service/dto/entity/provider(MapProvider) 생성. M0에서 만든 빈 `JobModule`을 채운다.
5. **MapProvider 인터페이스 격리**: Naver Map 좌표 처리(주소→좌표 변환, 좌표 유효성)를 `MapProvider` 포트 뒤로 숨기고, MVP는 `StubMapProvider`(좌표 직접 입력/검증만) 주입.
6. **`POST /v3/jobs` 구현**: DTO 검증 → `EmployerProfile` 소유 확인 → 좌표 유효성(MapProvider) → `Job` 생성(`status=open`) → AuditEvent 기록.
7. **`GET /v3/jobs/{id}` 구현**: 단건 조회 + 역할별 가시성(소유 구인자/기관/시스템).
8. **`POST /v3/jobs/{id}/close` 구현**: 상태 머신 전이(`open|matching|filled → cancelled` 또는 명시적 종료). 이미 종료/완료 공고는 멱등 처리.
9. **상태 머신 가드**: `open → matching → filled → done`, 임의 시점 `cancelled` 허용 규칙을 service 레이어에 강제.
10. **반복 공고(S) 설계 메모**: `recurrence_rule` 컬럼만 선반영(NULL 허용), 실제 재등록 잡 스케줄러는 후순위. 본 마일스톤은 스키마와 "복제 등록" 헬퍼까지만.
11. **구인자 앱 폼 UI**: 아이콘 그리드 → 날짜 피커 → 인원/일당 스텝퍼 → 픽업 토글 → 위치 핀. 단계 최소화로 1분 등록.
12. **테스트**: 필수값 검증, 좌표 유효성, 상태 전이, 1분 등록 UX 계측.

---

#### 2. 데이터 스키마 (소유 테이블 DDL)

> `EmployerProfile`, `Agency`는 M1 소유 — 외래키로만 참조하고 재정의하지 않는다. PostGIS는 `geography(Point,4326)`(거리 미터 단위, 한국 좌표 적합)를 사용한다.

```sql
-- B2GProgram (M2 소유): 지자체·센터·농협 사업 단위. Job이 선택적으로 연결.
CREATE TABLE b2g_program (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id       UUID NOT NULL REFERENCES agency(id),          -- M1 소유 테이블 참조
  program_name    VARCHAR(120) NOT NULL,
  budget_code     VARCHAR(60)  NOT NULL,
  period_start    DATE NOT NULL,
  period_end      DATE NOT NULL,
  support_policy  JSONB NOT NULL DEFAULT '{}'::jsonb,           -- 지원금 정책(지원율/상한 등). 계산은 M6.
  report_template_id UUID,                                      -- 리포트 양식(M8). 본 마일스톤은 보관만.
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT b2g_period_valid CHECK (period_end >= period_start)
);
CREATE INDEX idx_b2g_program_agency ON b2g_program (agency_id);

-- enum 정의 (Job 컬럼 타입)
CREATE TYPE job_work_type AS ENUM (
  'harvest',     -- 수확
  'sorting',     -- 선별
  'cleaning',    -- 청소
  'dishwashing', -- 설거지
  'packing',     -- 포장
  'etc'          -- 기타(확장 여지)
);
CREATE TYPE job_intensity   AS ENUM ('low','medium','high');     -- 작업 강도
CREATE TYPE job_posture      AS ENUM ('sitting','standing','mixed','bending'); -- 작업 자세
CREATE TYPE job_load_weight  AS ENUM ('none','light','medium','heavy');        -- 짐 무게
CREATE TYPE job_status       AS ENUM ('open','matching','filled','done','cancelled');

-- Job (M2 소유): 아이콘 기반 공고
CREATE TABLE job (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employer_id     UUID NOT NULL REFERENCES employer_profile(user_id), -- M1 소유 참조
  program_id      UUID REFERENCES b2g_program(id),                    -- NULL = 민간 구인자 공고
  title           VARCHAR(120) NOT NULL,
  work_type       job_work_type NOT NULL,
  intensity       job_intensity  NOT NULL DEFAULT 'medium',
  posture         job_posture    NOT NULL DEFAULT 'mixed',
  load_weight     job_load_weight NOT NULL DEFAULT 'light',
  accessibility_tags JSONB NOT NULL DEFAULT '[]'::jsonb,  -- 예: ["no_stairs","shade_provided","restroom_near"]
  wage_per_day    INTEGER NOT NULL,                       -- 일당(원, 세전)
  work_date       DATE NOT NULL,
  start_time      TIME NOT NULL,
  end_time        TIME NOT NULL,
  headcount       SMALLINT NOT NULL,                      -- 모집 인원
  -- 작업지 좌표 (PostGIS, 단일 진실원천)
  site_geog       geography(Point,4326) NOT NULL,
  site_lat        DOUBLE PRECISION NOT NULL,              -- 입출력 보조
  site_lng        DOUBLE PRECISION NOT NULL,
  site_address    VARCHAR(200),
  -- 픽업/집결지
  pickup_required BOOLEAN NOT NULL DEFAULT false,
  pickup_geog     geography(Point,4326),                  -- pickup_required=true 시 필수
  pickup_lat      DOUBLE PRECISION,
  pickup_lng      DOUBLE PRECISION,
  pickup_address  VARCHAR(200),
  -- 반복 공고(S): 스키마만 선반영
  recurrence_rule JSONB,                                  -- 예: {"freq":"weekly","by_day":["mon","wed"],"until":"2026-09-30"}
  source_job_id   UUID REFERENCES job(id),                -- 반복/복제 원본 추적
  status          job_status NOT NULL DEFAULT 'open',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT job_headcount_positive CHECK (headcount BETWEEN 1 AND 100),
  CONSTRAINT job_wage_positive      CHECK (wage_per_day > 0),
  CONSTRAINT job_time_valid         CHECK (end_time > start_time),
  CONSTRAINT job_pickup_consistent  CHECK (
    (pickup_required = false) OR (pickup_geog IS NOT NULL)
  )
);

-- 인덱스: 거리/지오펜스 쿼리(M4·M5)와 구인자/상태 조회용
CREATE INDEX idx_job_site_geog   ON job USING GIST (site_geog);
CREATE INDEX idx_job_pickup_geog ON job USING GIST (pickup_geog);
CREATE INDEX idx_job_employer    ON job (employer_id);
CREATE INDEX idx_job_status_date ON job (status, work_date);
CREATE INDEX idx_job_program     ON job (program_id) WHERE program_id IS NOT NULL;
```

> `site_geog`/`pickup_geog`는 입력 시 `ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography`로 생성한다(경도가 먼저). 보조 `*_lat/_lng`는 트리거 또는 service 레이어에서 동기화한다.

##### 2.1 공고 상태 머신 (`status`)

```text
        ┌─────────────────────────── cancelled ◀── (임의 시점, 종료/완료 전)
        │                                  ▲
   open ──▶ matching ──▶ filled ──▶ done   │
    │          │           │               │
    └──────────┴───────────┴───────────────┘
```

| 현재 상태 | 허용 전이 | 트리거 | 소유 |
|---|---|---|---|
| `open` | `matching` | 첫 후보 노출/신청 발생 | M4 |
| `open` | `cancelled` | 구인자 종료(`/close`) | **M2** |
| `matching` | `filled` | 정원 충족 확정 | M4 |
| `matching` | `cancelled` | 구인자 종료(`/close`) | **M2** |
| `filled` | `done` | 근무 완료 검증(`WorkCompletionProof.verified`) | M6 |
| `filled` | `cancelled` | 구인자 종료(`/close`, 정책상 경고) | **M2** |
| `done`/`cancelled` | (종단) | 변경 불가, `/close` 멱등 응답 | **M2** |

본 마일스톤은 `→ cancelled`(via `/close`) 전이만 소유한다. `matching`/`filled`/`done`으로의 전이는 M4·M6이 호출하나, **전이 검증 가드는 `JobService`에 둔다**(타 모듈은 `JobService.transition()` 포트를 통해 전이).

---

#### 3. API 명세 (소유 엔드포인트만)

##### 3.1 `POST /v3/jobs` — 아이콘 기반 공고 생성

- 허용 역할(RBAC): `employer`(본인 공고만), `system`.
- 요청 본문(JSON):

```json
{
  "title": "사과 수확 도와주실 분",
  "workType": "harvest",
  "intensity": "medium",
  "posture": "standing",
  "loadWeight": "light",
  "accessibilityTags": ["shade_provided", "restroom_near"],
  "wagePerDay": 90000,
  "workDate": "2026-06-20",
  "startTime": "07:00",
  "endTime": "12:00",
  "headcount": 3,
  "site": { "lat": 36.1234, "lng": 127.5678, "address": "충북 영동군 ..." },
  "pickupRequired": true,
  "pickup": { "lat": 36.1300, "lng": 127.5700, "address": "영동읍 농협 앞" },
  "programId": null,
  "recurrenceRule": null
}
```

- 성공 응답 `201 Created`:

```json
{
  "id": "1f0a2b3c-...",
  "employerId": "9c8b...",
  "title": "사과 수확 도와주실 분",
  "workType": "harvest",
  "intensity": "medium",
  "posture": "standing",
  "loadWeight": "light",
  "accessibilityTags": ["shade_provided", "restroom_near"],
  "wagePerDay": 90000,
  "workDate": "2026-06-20",
  "startTime": "07:00",
  "endTime": "12:00",
  "headcount": 3,
  "site": { "lat": 36.1234, "lng": 127.5678, "address": "충북 영동군 ..." },
  "pickupRequired": true,
  "pickup": { "lat": 36.1300, "lng": 127.5700, "address": "영동읍 농협 앞" },
  "programId": null,
  "status": "open",
  "createdAt": "2026-06-17T09:12:00+09:00"
}
```

- 상태코드: `201` 생성, `400` 검증 실패(필수값 누락·시간 역전·인원/일당 범위·픽업 좌표 누락), `401` 미인증, `403` 타인 명의 또는 비-employer, `422` 좌표 유효성 실패(MapProvider 거절).

##### 3.2 `GET /v3/jobs/{id}` — 공고 단건 조회

- 허용 역할: `employer`(본인 공고), `agency_admin`(연결된 program 소속), `system`. `senior`는 본 엔드포인트 비노출(매칭 후보는 M4 경로로만 노출).
- 성공 응답 `200 OK`: 위 생성 응답과 동일 스키마 + 집계 보조 필드(`recommendationCount`, `confirmedCount`는 M4 데이터가 있을 때만 포함, 없으면 0).
- 상태코드: `200`, `401`, `403`(가시성 없음), `404`(미존재).

##### 3.3 `POST /v3/jobs/{id}/close` — 공고 종료

- 허용 역할: `employer`(본인 공고), `system`.
- 요청 본문(선택): `{ "reason": "filled_externally" }`
- 성공 응답 `200 OK`:

```json
{ "id": "1f0a2b3c-...", "status": "cancelled", "closedAt": "2026-06-17T10:00:00+09:00" }
```

- 멱등: 이미 `cancelled`/`done`인 공고에 호출 시 `200`으로 현재 상태 그대로 반환(에러 아님).
- 상태코드: `200`, `401`, `403`, `404`, `409`(전이 불가 — 정의되지 않은 상태 조합일 때만).

| 메서드 | 경로 | 허용 역할 | 성공 코드 |
|---|---|---|---|
| POST | `/v3/jobs` | employer, system | 201 |
| GET | `/v3/jobs/mine` | employer, system | 200 |
| GET | `/v3/jobs/{id}` | employer, agency_admin, system | 200 |
| POST | `/v3/jobs/{id}/close` | employer, system | 200 |

##### 3.4 `GET /v3/jobs/mine` — 내 공고 목록 요약

> **라우트 선언 순서 필수**: `job.controller.ts`에서 `@Get('mine')` 핸들러를 `@Get(':id')` 보다 반드시 **앞에** 선언한다. NestJS는 등록 순서대로 라우트를 매칭하므로, `:id`가 먼저 등록되면 `ParseUUIDPipe`가 `"mine"` 문자열을 UUID로 파싱 실패하여 `400`을 반환한다.

- **허용 역할**: `employer`(본인 공고만), `system`. `@Roles('employer','system')`.
- **필터**: `employer` 역할은 `WHERE job.employerId = actor.id`. `system`은 필터 없음.
- **정렬**: `workDate DESC, createdAt DESC`.
- **성공 응답 `200 OK`**: `{ jobs: JobSummary[] }`

```typescript
// JobSummary DTO (apps/backend/src/modules/job/dto/job-summary.dto.ts)
export class JobSummaryDto {
  id: string;                    // UUID
  title: string;
  workType: JobWorkType;
  workDate: string;              // 'YYYY-MM-DD'
  startTime: string;             // 'HH:mm'
  endTime: string;               // 'HH:mm'
  status: JobStatus;
  headcount: number;
  confirmedCount: number;        // Application.status === 'confirmed' 집계
  appliedCount: number;          // Application.status === 'applied' 집계
}
```

- **구현 규약**: `JobService.listMine(actor)` 구현. 공고별 application 카운트는 groupBy jobId 단일 집계 쿼리(N+1 금지). 신청 없는 공고는 0 디그레이드(LEFT JOIN 또는 서브쿼리).
- **상태코드**: `200`, `401`, `403`.

---

#### 4. 백엔드 모듈/파일 구조 (NestJS)

```text
src/job/
├── job.module.ts
├── job.controller.ts          # 3개 엔드포인트
├── job.service.ts             # 생성/조회/종료 + 상태 전이 가드
├── dto/
│   ├── create-job.dto.ts      # POST /v3/jobs 요청 검증 (class-validator)
│   ├── job-response.dto.ts    # 응답 직렬화
│   └── close-job.dto.ts
├── entities/
│   ├── job.entity.ts          # geography 컬럼 매핑
│   └── b2g-program.entity.ts
├── enums/
│   └── job.enums.ts           # work_type/intensity/posture/load_weight/status
└── providers/
    ├── map.provider.ts        # MapProvider 인터페이스(Port)
    ├── stub-map.provider.ts   # MVP: 좌표 유효성만 검증
    └── naver-map.provider.ts  # 후속: 실연동 (주소→좌표)
```

##### 4.1 핵심 인터페이스 시그니처 (TypeScript)

```typescript
// providers/map.provider.ts — Naver Map 좌표 처리 격리 포트
export interface Coordinate { lat: number; lng: number; }

export interface MapProvider {
  /** 좌표가 서비스 영역(국내) 내 유효한지 검증. 실패 시 422. */
  validateCoordinate(c: Coordinate): Promise<{ valid: boolean; reason?: string }>;
  /** 주소 → 좌표 (후속 실연동. MVP stub은 미구현/throw). */
  geocode(address: string): Promise<Coordinate>;
}
export const MAP_PROVIDER = Symbol('MAP_PROVIDER');

// job.service.ts — 공개 시그니처
export interface JobService {
  create(employerId: string, dto: CreateJobDto): Promise<JobResponseDto>;
  findById(id: string, actor: AuthActor): Promise<JobResponseDto>;
  close(id: string, actor: AuthActor, reason?: string): Promise<JobResponseDto>;
  /** 타 모듈(M4/M6)이 상태 전이를 요청하는 유일한 진입점 — 가드 일원화 */
  transition(id: string, to: JobStatus, by: 'match' | 'payout' | 'employer' | 'system'): Promise<void>;
}
```

---

#### 5. 핵심 로직/알고리즘

##### 5.1 공고 생성 (좌표 처리 + 검증, 정밀 의사코드)

```typescript
async create(employerId: string, dto: CreateJobDto): Promise<JobResponseDto> {
  // 1) 소유/역할 검증은 컨트롤러 가드(RBAC)에서 선행. 여기선 employerId 신뢰.
  // 2) 픽업 일관성 (DTO 레벨에서도 검증하나 service에서 재확인)
  if (dto.pickupRequired && !dto.pickup) {
    throw new BadRequestException('pickup_required=true 이면 집결지 좌표 필수');
  }
  // 3) 좌표 유효성 — MapProvider 포트로 위임(Naver 격리)
  const siteCheck = await this.mapProvider.validateCoordinate(dto.site);
  if (!siteCheck.valid) throw new UnprocessableEntityException(siteCheck.reason);
  if (dto.pickup) {
    const pk = await this.mapProvider.validateCoordinate(dto.pickup);
    if (!pk.valid) throw new UnprocessableEntityException(pk.reason);
  }
  // 4) program 연결 시 소속/기간 검증
  if (dto.programId) {
    const prog = await this.programRepo.findById(dto.programId);
    if (!prog) throw new BadRequestException('존재하지 않는 사업');
    if (dto.workDate < prog.periodStart || dto.workDate > prog.periodEnd)
      throw new BadRequestException('작업일이 사업 기간 밖');
  }
  // 5) 엔티티 생성 — geography는 lng,lat 순서 주의
  const job = this.jobRepo.create({
    employerId, ...dto, status: 'open',
    siteGeog: () => `ST_SetSRID(ST_MakePoint(${dto.site.lng}, ${dto.site.lat}), 4326)::geography`,
    pickupGeog: dto.pickup
      ? () => `ST_SetSRID(ST_MakePoint(${dto.pickup.lng}, ${dto.pickup.lat}), 4326)::geography`
      : null,
  });
  const saved = await this.jobRepo.save(job);
  // 6) 감사 로그 (DoD: 전 구간 AuditEvent)
  await this.audit.record({ actorType: 'user', actorId: employerId,
    eventType: 'job.created', entityType: 'Job', entityId: saved.id });
  return JobResponseDto.from(saved);
}
```

> 주입 원칙: `MapProvider`(외부 지도), `AuditPort`(M9 소유 Audit)는 인터페이스로 주입한다. `Application`/`MatchRecommendation` 집계가 필요하면 M4가 제공하는 read 포트를 주입받아 0 기본값으로 디그레이드.

##### 5.2 상태 전이 가드 (전이 일원화)

```typescript
private static readonly ALLOWED: Record<JobStatus, JobStatus[]> = {
  open:      ['matching', 'cancelled'],
  matching:  ['filled', 'cancelled'],
  filled:    ['done', 'cancelled'],
  done:      [],
  cancelled: [],
};

async transition(id: string, to: JobStatus, by: string): Promise<void> {
  const job = await this.jobRepo.findByIdOrThrow(id);
  if (job.status === to) return;                       // 멱등
  if (!JobService.ALLOWED[job.status].includes(to))
    throw new ConflictException(`전이 불가: ${job.status} → ${to}`);
  job.status = to; job.updatedAt = new Date();
  await this.jobRepo.save(job);
  await this.audit.record({ actorType: 'system', eventType: `job.${to}`,
    entityType: 'Job', entityId: id });
}
// close()는 transition(id, 'cancelled', 'employer')의 래퍼 + closedAt 반환
```

##### 5.3 반복 공고(S) 설계 메모

- **스키마 선반영만**: `recurrence_rule`(JSONB), `source_job_id`(원본 추적). 본 마일스톤 코드 범위는 "기존 공고 복제 생성" 헬퍼(`cloneFrom(jobId, newDate)`)까지.
- **후속(S)**: BullMQ 스케줄러가 `recurrence_rule`을 읽어 `work_date`만 갱신해 새 `Job`을 `open`으로 생성. 매칭 이력은 승계하지 않는다(신규 공고로 취급). 본 마일스톤에서는 미구현, 인터페이스(`RecurringJobScheduler`)만 선언.

---

#### 6. 클라이언트 상세 (구인자 앱)

> Kotlin + Jetpack Compose. 목표는 "버튼으로 공고를 낸다"(PRD 1.1) — 입력 단계를 최소화하고 한 화면 스크롤로 완결.

| 컴포넌트 | 설명 | 입력 → 필드 |
|---|---|---|
| WorkTypeGrid | 아이콘 그리드(수확/선별/청소/설거지/포장/기타) 2×3, 단일 선택 | `workType` |
| IntensityChips | 강도 칩(낮음/보통/높음) | `intensity` |
| PostureChips | 자세 칩(앉아서/서서/혼합/허리굽힘) | `posture` |
| LoadWeightChips | 짐 무게 칩(없음/가벼움/보통/무거움) | `loadWeight` |
| AccessibilityToggles | 접근성 태그 토글(그늘/화장실 인접/계단 없음 등) | `accessibilityTags[]` |
| DatePicker | 날짜 피커(오늘/내일 빠른 선택 + 캘린더) | `workDate` |
| TimeRange | 시작·종료 시간 피커 | `startTime`/`endTime` |
| HeadcountStepper | 인원 스텝퍼(−/+), 기본 1 | `headcount` |
| WageStepper | 일당 스텝퍼(1,000원 단위 −/+ + 직접 입력) | `wagePerDay` |
| PickupToggle + MapPin | 픽업 제공 토글, ON 시 집결지 지도 핀 | `pickupRequired`/`pickup` |
| SiteMapPin | 작업 위치 핀(Naver Map), 기본값 = EmployerProfile 기본 작업지 | `site` |

- **1분 등록 동선**: 기본값(기본 작업지·보통 강도·인원 1·전일 일당 기억값) 프리필 → 아이콘 1탭 + 날짜 1탭 + 등록. 변경 없는 항목은 건너뛴다.
- **접근성**: 구인자 앱도 큰 터치 영역, 명확한 라벨, 선택 상태 색+아이콘 이중 표기(색맹 대응). 등록 완료 시 햅틱/토스트 피드백.
- **검증 UX**: 픽업 ON인데 집결지 미선택, 종료<시작 시간, 일당 0 등은 등록 버튼 비활성 + 인라인 안내.

---

#### 7. 외부 의존성 Mock → 실연동 전략

| 의존성 | MVP 시작 | 실연동 전환 조건 |
|---|---|---|
| Naver Map(좌표) | `StubMapProvider`: 좌표 범위(국내 위경도) 유효성만 검증, 직접 입력 | 주소→좌표 변환 필요 시점에 `NaverMapProvider` 교체(§5의 §1 격리 유지로 비즈니스 로직 무변경) |
| 반복 공고 스케줄러 | 인터페이스 선언 + 복제 헬퍼만 | 우선순위 S 진입 시 BullMQ 잡 구현 |

**원칙**: 지도 연동은 `MAP_PROVIDER` 토큰으로 환경별 구현 주입. `geocode()`는 stub에서 미지원(throw)이며, MVP는 좌표 직접 입력만 받으므로 호출 경로 없음.

---

#### 8. 테스트 케이스 (TRD §12 매핑)

> 본 마일스톤은 TRD §12의 직접 영역은 아니나, 매칭(거리/위치)·접근성·보안(권한 분리) 영역의 입력 데이터 정합성을 책임진다.

| # | 영역(TRD §12) | 케이스 | 기대 |
|---|---|---|---|
| T1 | 매칭(경계값) | 필수값 누락(workType/workDate/headcount/wage) | `400` 각 필드 에러 |
| T2 | 매칭(경계값) | `endTime <= startTime` | `400` 시간 역전 |
| T3 | 매칭(경계값) | `headcount=0` 또는 `>100`, `wagePerDay<=0` | `400` 범위 위반 |
| T4 | 통근/매칭(좌표) | `pickupRequired=true` & `pickup` 누락 | `400` 픽업 좌표 필수 |
| T5 | 통근/매칭(좌표) | 국내 범위 밖 좌표 입력 | `422` MapProvider 거절 |
| T6 | 통근/매칭(좌표) | 정상 좌표 → `site_geog` 저장 후 `ST_X/ST_Y`가 입력 lat/lng와 일치 | 일치 |
| T7 | 보안(권한 분리) | 타 구인자 명의로 생성/조회/종료 시도 | `403` |
| T8 | 보안(권한 분리) | `senior` 역할이 `GET /v3/jobs/{id}` 호출 | `403` |
| T9 | 상태 머신 | `done`/`cancelled` 공고에 `/close` 재호출 | `200` 멱등(상태 유지) |
| T10 | 상태 머신 | 미정의 전이(`done → matching`) 시도 | `409` |
| T11 | 사업 연결 | `programId`의 기간 밖 `workDate` | `400` |
| T12 | 접근성/UX | 기본값 프리필 상태에서 아이콘1탭+날짜1탭+등록까지 1분 이내(앱 계측) | ≤60초 |
| T13 | 반복(S) | `cloneFrom(jobId, newDate)`가 좌표/태그 승계하고 `source_job_id` 설정 | 승계 확인 |

---

#### 9. 완료 기준 (Definition of Done)

- [ ] `b2g_program`, `job` 마이그레이션이 PostGIS `geography` 컬럼 + GiST 인덱스 포함으로 적용된다
- [ ] `POST /v3/jobs`·`GET /v3/jobs/{id}`·`POST /v3/jobs/{id}/close`가 인증·RBAC·구조화 로그를 통과한다
- [ ] 상태 전이 가드(`transition`)와 멱등 `/close`에 단위 테스트가 있다(T9·T10)
- [ ] 좌표 유효성·필수값 검증 단위 테스트가 있다(T1~T6)
- [ ] Naver Map 좌표 처리가 `MapProvider` 인터페이스 뒤에 있고 `StubMapProvider`로 동작한다
- [ ] `job.created`/`job.cancelled` 이벤트가 `AuditEvent`에 기록된다
- [ ] 구인자 앱에서 공고 생성 → 조회 → 종료 데모가 staging에서 동작한다
- [ ] "1분 등록" UX 계측 포인트(폼 진입~등록 완료 시간)가 심어졌다(FR-E-01 KPI)
- [ ] 반복 공고(S)는 스키마 선반영 + 복제 헬퍼까지만 완료하고 스케줄러는 후속으로 명시한다

### M3 — AI 음성 접수 (Voice/NLU, 시니어 앱)

**목표**: 시니어가 화면 중앙 대형 마이크 버튼을 눌러 말로 원하는 일을 접수하고, 시스템은 발화를 시간·작업·거리·작업강도·지급선호 슬롯으로 자동 구조화한다. 인식이 불확실하면(`confidence < threshold`) 큰 글씨 선택지로 재확인한다. 음성 원본은 기본 비저장이며 품질개선 동의 시에만 제한 저장한다.

**선행 조건(의존성)**: M1(인증·`User`·`SeniorProfile`·RBAC·JWT 역할 클레임). `SeniorProfile`의 `home_lat/lng`, `preferred_time_windows`, `avoid_work_types`, `font_scale`, `tts_enabled`를 NLU 컨텍스트로 읽는다.

**데모 산출물**: "내일 오전 가까운 사과 작업 찾아줘" 발화 → STT 텍스트 → `POST /v3/voice/intents` → 슬롯 추출 JSON 응답. 인식 모호 케이스에서 큰 글씨 선택지 재확인 UI가 뜨고, 사용자가 고르면 확정 슬롯이 반환되는 흐름을 staging에서 시연.

**FR 커버**: FR-S-01·02·10, FR-A-01

> **격리 포인트**: STT/TTS와 NLU는 인터페이스(Port)로 분리한다. NLU는 규칙기반(사전+정규식) 1차 구현으로 시작하고, 정확도는 PoC(로드맵 Phase 0/1, 미해결 이슈 #5)에서 측정 후 클라우드 NLU/STT 폴백을 동일 인터페이스 뒤로 교체한다. 비즈니스 로직(슬롯 스키마, 재확인 계약)은 Provider 교체와 무관하게 고정한다.

---

#### M3.1 상세 작업 분해

1. `VoiceIntent` 테이블 마이그레이션(소유 테이블, M3 단독). PostGIS 불필요, JSONB 컬럼 1개.
2. NLU 도메인 모듈 골격 생성: `voice` NestJS 모듈(controller/service/dto/entity/provider).
3. 슬롯 추출 스키마(`ExtractedSlots`) JSON 타입 정의 — TRD §8.1 슬롯 목록(날짜/시간·작업·거리·작업강도·지급선호) 그대로 매핑.
4. `NluProvider` 인터페이스(Port) 정의 + 규칙기반 1차 구현(`RuleBasedNluProvider`): 사전 + 정규식.
5. `normalizeDialect` 사투리 정규화 사전 1차 설계 및 함수 구현.
6. `classifyIntent` + `extractSlots` + `computeConfidence` 구현(TRD §8.1 `parseVoice` 의사코드를 실제 TypeScript로).
7. `POST /v3/voice/intents` 엔드포인트: STT 텍스트 입력 → 의도/슬롯/신뢰도 반환. `confidence < threshold` 시 재확인 페이로드 반환.
8. `confidence` 임계값 분기 및 큰 글씨 선택지 재확인 서버/클라이언트 계약 확정.
9. `SttProvider`/`TtsProvider` 인터페이스 정의(온디바이스 우선·Cloud 폴백 격리). 백엔드는 STT 결과 텍스트만 수신(STT 자체는 앱 온디바이스 우선).
10. 음성 원본 비저장 구현: 기본 `raw_text`만 저장, 원본 오디오는 저장하지 않음. 품질개선 동의 플래그(`SeniorProfile.welfare_flags`와 별개의 동의 레코드) 시에만 제한 저장 경로.
11. 시니어 앱: 중앙 대형 마이크 버튼, 온디바이스 STT 연동, STT 결과 큰 글씨 확인, TTS 안내, 햅틱.
12. 접근성: 고대비 테마, 200% 글꼴(폰트 스케일), TalkBack 라벨, 큰 터치 영역(최소 48dp, 마이크 버튼 권장 200dp+).
13. 단위 테스트(사투리/저속/잡음/재확인) + 슬롯 추출 정확도 픽스처.

---

#### M3.2 데이터 스키마 (소유 테이블: `VoiceIntent`)

이 마일스톤이 소유한 테이블은 `VoiceIntent` 하나다. `User`는 M1 소유이므로 FK 이름으로만 참조한다.

```sql
-- VoiceIntent: 시니어 음성 접수 1건의 원문 텍스트 + 의도 분류 + 추출 슬롯 + 신뢰도
CREATE TABLE voice_intent (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id              UUID NOT NULL REFERENCES "user"(id),            -- M1 소유 테이블 참조
    raw_text             TEXT NOT NULL,                                  -- STT 결과 텍스트(음성 원본 아님)
    intent_type          VARCHAR(32) NOT NULL DEFAULT 'job_search',      -- job_search | check_schedule | check_payout | unknown
    extracted_slots_json JSONB NOT NULL DEFAULT '{}'::jsonb,             -- M3.3 ExtractedSlots 스키마
    confidence           NUMERIC(4,3) NOT NULL DEFAULT 0.000,            -- 0.000 ~ 1.000
    needs_confirmation   BOOLEAN NOT NULL DEFAULT FALSE,                 -- confidence < threshold 여부
    nlu_provider         VARCHAR(32) NOT NULL DEFAULT 'rule_based',      -- rule_based | cloud (폴백 추적)
    audio_stored         BOOLEAN NOT NULL DEFAULT FALSE,                 -- 품질개선 동의 시에만 TRUE
    audio_ref            TEXT,                                           -- 동의 저장 시 오브젝트 스토리지 키, 기본 NULL
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_intent_type CHECK (intent_type IN ('job_search','check_schedule','check_payout','unknown')),
    CONSTRAINT chk_confidence CHECK (confidence >= 0 AND confidence <= 1),
    CONSTRAINT chk_audio_ref_requires_consent CHECK (audio_stored = TRUE OR audio_ref IS NULL)
);

CREATE INDEX idx_voice_intent_user_created ON voice_intent (user_id, created_at DESC);
CREATE INDEX idx_voice_intent_needs_confirm ON voice_intent (needs_confirmation) WHERE needs_confirmation = TRUE;
CREATE INDEX idx_voice_intent_slots_gin ON voice_intent USING GIN (extracted_slots_json);
```

> **음성 원본 비저장 원칙(TRD §9.1)**: `raw_text`는 STT가 산출한 텍스트이며 오디오 원본이 아니다. 오디오 원본은 기본적으로 어떤 컬럼에도 저장하지 않는다. 품질개선 동의가 있을 때만 `audio_stored=TRUE`로 표시하고 오브젝트 스토리지에 별도 저장한 키를 `audio_ref`에 넣는다. `chk_audio_ref_requires_consent` 제약이 동의 없는 원본 참조를 DB 레벨에서 차단한다.

---

#### M3.3 슬롯 추출 스키마 (`ExtractedSlots` JSON)

TRD §8.1 슬롯 목록을 그대로 구조화한다. 각 슬롯은 추출 실패 시 `null`이며, 정규화된 표준값과 원문 매칭 토큰을 함께 보관한다.

```jsonc
// extracted_slots_json 구조 (TRD §8.1 슬롯 목록 1:1 매핑)
{
  "dateTime": {                         // 날짜/시간: 오늘, 내일, 오전, 오후, 요일
    "relativeDay": "tomorrow",          // today | tomorrow | day_after_tomorrow | null
    "weekday": null,                    // mon..sun | null
    "timeOfDay": "morning",             // morning | afternoon | evening | null
    "matchedTokens": ["내일", "오전"]
  },
  "workType": {                         // 작업: 수확, 선별, 청소, 설거지, 포장
    "code": "harvest",                  // harvest | sorting | cleaning | dishwashing | packing | null
    "crop": "apple",                    // 선택적 작물 힌트(사과 등), 없으면 null
    "matchedTokens": ["사과", "작업"]
  },
  "distance": {                         // 거리: 가까운, 걸어서, 픽업 필요
    "preference": "near",               // near | walkable | pickup_required | null
    "matchedTokens": ["가까운"]
  },
  "workIntensity": {                    // 작업강도: 앉아서, 서서, 무거운 짐 없음
    "posture": null,                    // sitting | standing | null
    "noHeavyLoad": false,               // true | false
    "matchedTokens": []
  },
  "payoutPreference": {                 // 지급 선호: 당일 지급, 계좌 지급
    "timing": null,                     // same_day | null
    "method": null,                     // bank_account | null
    "matchedTokens": []
  }
}
```

---

#### M3.4 API 명세 (소유 엔드포인트: `POST /v3/voice/intents`)

| 항목 | 값 |
|---|---|
| Method / Path | `POST /v3/voice/intents` |
| 설명 | STT 텍스트 → 의도/슬롯 추출, 신뢰도 산출, 필요 시 재확인 페이로드 반환 |
| 허용 역할(RBAC) | `Senior` (본인). `System`은 내부 호출 가능. `Employer`/`AgencyAdmin` 불가 |
| 인증 | JWT 필수. `user_id`는 토큰에서 도출(요청 바디로 위조 불가) |

**요청 JSON**

```json
{
  "rawText": "내일 오전에 가까운 사과 작업 찾아줘",
  "audioConsent": false
}
```

**응답 200 (신뢰도 충분, `confidence >= threshold`)**

```json
{
  "id": "8f1c2d34-aaaa-bbbb-cccc-1234567890ab",
  "intentType": "job_search",
  "confidence": 0.86,
  "needsConfirmation": false,
  "slots": {
    "dateTime": { "relativeDay": "tomorrow", "weekday": null, "timeOfDay": "morning", "matchedTokens": ["내일", "오전"] },
    "workType": { "code": "harvest", "crop": "apple", "matchedTokens": ["사과", "작업"] },
    "distance": { "preference": "near", "matchedTokens": ["가까운"] },
    "workIntensity": { "posture": null, "noHeavyLoad": false, "matchedTokens": [] },
    "payoutPreference": { "timing": null, "method": null, "matchedTokens": [] }
  }
}
```

**응답 200 (신뢰도 부족, `confidence < threshold` → 큰 글씨 재확인)**

```json
{
  "id": "8f1c2d34-aaaa-bbbb-cccc-0987654321ff",
  "intentType": "job_search",
  "confidence": 0.41,
  "needsConfirmation": true,
  "slots": {
    "dateTime": { "relativeDay": null, "weekday": null, "timeOfDay": "morning", "matchedTokens": ["오전"] },
    "workType": { "code": null, "crop": null, "matchedTokens": [] },
    "distance": { "preference": "near", "matchedTokens": ["가까운"] },
    "workIntensity": { "posture": null, "noHeavyLoad": false, "matchedTokens": [] },
    "payoutPreference": { "timing": null, "method": null, "matchedTokens": [] }
  },
  "confirmation": {
    "ttsPrompt": "어떤 일을 찾으시는지 골라 주세요.",
    "questions": [
      {
        "slot": "workType",
        "questionText": "무슨 일을 찾으세요?",
        "choices": [
          { "value": "harvest", "label": "수확 (따기)", "iconRef": "ic_harvest" },
          { "value": "sorting", "label": "선별 (고르기)", "iconRef": "ic_sorting" },
          { "value": "packing", "label": "포장 (담기)", "iconRef": "ic_packing" }
        ]
      },
      {
        "slot": "dateTime.relativeDay",
        "questionText": "언제 가시겠어요?",
        "choices": [
          { "value": "today", "label": "오늘", "iconRef": "ic_today" },
          { "value": "tomorrow", "label": "내일", "iconRef": "ic_tomorrow" }
        ]
      }
    ]
  }
}
```

**재확인 확정 요청(같은 엔드포인트, 동일 `id` 갱신)** — 클라이언트가 선택지를 고른 뒤 보낸다.

```json
{
  "rawText": "내일 오전에 가까운 사과 작업 찾아줘",
  "confirmIntentId": "8f1c2d34-aaaa-bbbb-cccc-0987654321ff",
  "resolvedSlots": {
    "workType": { "code": "harvest" },
    "dateTime": { "relativeDay": "tomorrow" }
  }
}
```

**상태 코드**

| 코드 | 의미 |
|---|---|
| 200 | 추출 성공(신뢰 충분) 또는 재확인 필요 페이로드 반환 |
| 400 | `rawText` 누락/공백, 또는 `resolvedSlots` 형식 오류 |
| 401 | 토큰 없음/만료 |
| 403 | 역할이 `Senior`/`System`이 아님 |
| 404 | `confirmIntentId`가 본인 소유 `VoiceIntent`가 아님 |
| 422 | STT 텍스트가 의미 추출 불가 수준(빈 의도) — `intentType=unknown`로 200 대신 422 정책 선택 가능(기본 200+unknown) |

---

#### M3.5 백엔드 모듈/파일 구조 (NestJS)

```text
src/modules/voice/
├── voice.module.ts
├── voice.controller.ts          # POST /v3/voice/intents
├── voice.service.ts             # parseVoice 오케스트레이션, 영속화, 재확인 결정
├── dto/
│   ├── create-voice-intent.dto.ts
│   └── voice-intent-response.dto.ts
├── entities/
│   └── voice-intent.entity.ts   # VoiceIntent ORM 엔티티
├── nlu/
│   ├── nlu.provider.ts          # NluProvider 인터페이스(Port)
│   ├── rule-based-nlu.provider.ts   # 사전 + 정규식 1차 구현
│   ├── dialect.dictionary.ts    # normalizeDialect 사투리 사전
│   └── slot.patterns.ts         # 슬롯별 정규식/사전 룰
└── speech/
    ├── stt.provider.ts          # SttProvider 인터페이스(앱 온디바이스 우선; 백엔드는 폴백용)
    └── tts.provider.ts          # TtsProvider 인터페이스(재확인 프롬프트 합성용)
```

**핵심 인터페이스 시그니처 (TypeScript)**

```typescript
// nlu/nlu.provider.ts — 외부/타 모듈 의존은 이 Port로만 주입
export interface NluContext {
  homeLat: number | null;
  homeLng: number | null;
  preferredTimeWindows: string[];   // SeniorProfile에서 주입 (M1 소유)
  avoidWorkTypes: string[];
}

export interface NluResult {
  intentType: 'job_search' | 'check_schedule' | 'check_payout' | 'unknown';
  slots: ExtractedSlots;
  confidence: number;                // 0..1
  provider: 'rule_based' | 'cloud';
}

export const NLU_PROVIDER = Symbol('NLU_PROVIDER');

export interface NluProvider {
  parse(normalizedText: string, ctx: NluContext): Promise<NluResult>;
}

// speech/stt.provider.ts — 온디바이스 우선, Cloud 폴백 격리
export const STT_PROVIDER = Symbol('STT_PROVIDER');
export interface SttProvider {
  // 앱이 온디바이스로 실패/저신뢰일 때만 백엔드가 Cloud STT 폴백 호출
  transcribe(audioRef: string, opts?: { locale?: string }): Promise<{ text: string; confidence: number }>;
}

// speech/tts.provider.ts — 재확인 프롬프트 음성 합성
export const TTS_PROVIDER = Symbol('TTS_PROVIDER');
export interface TtsProvider {
  synthesize(text: string, opts?: { locale?: string; rate?: number }): Promise<{ audioRef: string }>;
}
```

> Cloud STT/TTS 구현은 동일 인터페이스 뒤에서 환경 주입으로만 교체된다. MVP는 온디바이스(앱)만 사용하고 백엔드 `SttProvider`/`TtsProvider`는 Mock(NoOp) 구현으로 시작한다.

---

#### M3.6 핵심 로직 — `parseVoice` (TRD §8.1 실제 구현 수준)

```typescript
// voice.service.ts
const CONFIDENCE_THRESHOLD = 0.7;

export class VoiceService {
  constructor(
    @Inject(NLU_PROVIDER) private readonly nlu: NluProvider,
    private readonly repo: VoiceIntentRepository,
    private readonly profiles: SeniorProfilePort,   // M1 소유 데이터 read-only Port
  ) {}

  async parseVoice(userId: string, dto: CreateVoiceIntentDto): Promise<VoiceIntentResponse> {
    const ctx = await this.profiles.loadNluContext(userId);

    // 재확인 확정 경로: 사용자가 큰 글씨 선택지로 고른 값을 머지
    if (dto.confirmIntentId) {
      const prior = await this.repo.findOwned(dto.confirmIntentId, userId);  // 없으면 404
      const merged = mergeSlots(prior.extractedSlots, dto.resolvedSlots);
      const updated = await this.repo.update(prior.id, {
        extractedSlots: merged,
        confidence: 1.0,            // 사용자 확정값은 신뢰도 1.0
        needsConfirmation: false,
      });
      return toResponse(updated);
    }

    // 1차 추출
    const normalized = normalizeDialect(dto.rawText);     // 사투리 표준화
    const result = await this.nlu.parse(normalized, ctx);

    const needsConfirmation = result.confidence < CONFIDENCE_THRESHOLD;

    const saved = await this.repo.create({
      userId,
      rawText: dto.rawText,
      intentType: result.intentType,
      extractedSlots: result.slots,
      confidence: result.confidence,
      needsConfirmation,
      nluProvider: result.provider,
      audioStored: dto.audioConsent === true,   // 동의 시에만 원본 저장 경로 활성
      audioRef: null,                            // 원본은 별도 동의 파이프라인에서만 채움
    });

    return needsConfirmation
      ? toConfirmationResponse(saved)            // 큰 글씨 선택지 questions 포함
      : toResponse(saved);
  }
}
```

```typescript
// nlu/rule-based-nlu.provider.ts — 사전 + 정규식 1차 구현
@Injectable()
export class RuleBasedNluProvider implements NluProvider {
  async parse(text: string, ctx: NluContext): Promise<NluResult> {
    const slots = extractSlots(text, ctx);
    const intentType = classifyIntent(text, slots);
    const confidence = computeConfidence(slots, intentType);
    return { intentType, slots, confidence, provider: 'rule_based' };
  }
}

// nlu/slot.patterns.ts
const WORK_TYPE_DICT: Record<string, string> = {
  '수확': 'harvest', '따기': 'harvest', '딸': 'harvest',
  '선별': 'sorting', '고르': 'sorting',
  '청소': 'cleaning', '설거지': 'dishwashing',
  '포장': 'packing', '담기': 'packing',
};
const CROP_DICT: Record<string, string> = { '사과': 'apple', '배': 'pear', '감': 'persimmon', '고추': 'pepper' };

export function extractSlots(text: string, _ctx: NluContext): ExtractedSlots {
  const matchedDay =
    /오늘/.test(text) ? 'today' :
    /모레/.test(text) ? 'day_after_tomorrow' :
    /내일/.test(text) ? 'tomorrow' : null;

  const timeOfDay =
    /오전|아침/.test(text) ? 'morning' :
    /오후|점심|낮/.test(text) ? 'afternoon' :
    /저녁|밤/.test(text) ? 'evening' : null;

  const workEntry = Object.entries(WORK_TYPE_DICT).find(([k]) => text.includes(k));
  const cropEntry = Object.entries(CROP_DICT).find(([k]) => text.includes(k));

  const distance =
    /픽업|태워|차/.test(text) ? 'pickup_required' :
    /걸어|도보/.test(text) ? 'walkable' :
    /가까운|근처|동네/.test(text) ? 'near' : null;

  return {
    dateTime: {
      relativeDay: matchedDay,
      weekday: extractWeekday(text),
      timeOfDay,
      matchedTokens: collectTokens(text, ['오늘','내일','모레','오전','오후','아침','저녁']),
    },
    workType: {
      code: workEntry?.[1] ?? null,
      crop: cropEntry?.[1] ?? null,
      matchedTokens: collectTokens(text, [...Object.keys(WORK_TYPE_DICT), ...Object.keys(CROP_DICT)]),
    },
    distance: { preference: distance, matchedTokens: collectTokens(text, ['가까운','근처','동네','걸어','픽업']) },
    workIntensity: {
      posture: /앉아/.test(text) ? 'sitting' : /서서/.test(text) ? 'standing' : null,
      noHeavyLoad: /무거운\s*짐\s*없|가벼운/.test(text),
      matchedTokens: collectTokens(text, ['앉아','서서','무거운','가벼운']),
    },
    payoutPreference: {
      timing: /당일\s*지급|바로\s*돈/.test(text) ? 'same_day' : null,
      method: /계좌|통장/.test(text) ? 'bank_account' : null,
      matchedTokens: collectTokens(text, ['당일','계좌','통장']),
    },
  };
}

// 신뢰도 = 채워진 핵심 슬롯 비율 가중 합 (작업/시간/거리에 가중)
export function computeConfidence(s: ExtractedSlots, intent: string): number {
  if (intent === 'unknown') return 0.2;
  let score = 0;
  if (s.workType.code) score += 0.4;
  if (s.dateTime.relativeDay || s.dateTime.weekday || s.dateTime.timeOfDay) score += 0.3;
  if (s.distance.preference) score += 0.2;
  if (s.workIntensity.posture || s.workIntensity.noHeavyLoad) score += 0.05;
  if (s.payoutPreference.timing || s.payoutPreference.method) score += 0.05;
  return Math.min(1, Number(score.toFixed(3)));
}

export function classifyIntent(text: string, s: ExtractedSlots): NluResult['intentType'] {
  if (/지급|돈|얼마|소득|벌었/.test(text)) return 'check_payout';
  if (/일정|언제\s*가|어디\s*가|준비물/.test(text)) return 'check_schedule';
  if (s.workType.code || /일|알바|작업|찾아/.test(text)) return 'job_search';
  return 'unknown';
}
```

---

#### M3.7 `normalizeDialect` 사투리 사전 1차 설계

지역어·구어를 표준 토큰으로 치환해 정규식/사전 매칭률을 높인다. 사전은 코드에 박지 않고 `dialect.dictionary.ts`의 버전 관리 가능한 맵으로 관리하며, 추후 룰 테이블화한다.

```typescript
// nlu/dialect.dictionary.ts — 1차 사투리/구어 정규화 사전
export const DIALECT_MAP: ReadonlyArray<[RegExp, string]> = [
  // 경상/전라/충청 구어 → 표준어 토큰
  [/머시기|뭐시기|거시기/g, ''],            // 군더더기 제거
  [/하이소|하이도|해주이소|해도/g, '해줘'],
  [/찾아주이소|찾아도|찾아바/g, '찾아줘'],
  [/낼|니일/g, '내일'],
  [/아적|아척/g, '아침'],
  [/시방|지금막/g, '지금'],
  [/포도시|포도시롭게/g, ''],
  [/쪼매|쪼끔|째까/g, '조금'],
  [/가찹은|가찹게|가찹/g, '가까운'],
  [/거시기한\s*일/g, '일'],
  [/일거리|일자리|일감/g, '일'],
];

export function normalizeDialect(text: string): string {
  let out = text.trim();
  for (const [pattern, repl] of DIALECT_MAP) out = out.replace(pattern, repl);
  return out.replace(/\s+/g, ' ').trim();
}
```

> 1차 버전은 빈도 높은 표현 위주로 시작하고, CBT(로드맵 Phase 2) 발화 로그에서 미인식 토큰을 수집해 사전을 확장한다. 사전 항목은 테스트 픽스처로 회귀 보호한다.

---

#### M3.8 confidence < threshold 재확인 — 서버/클라이언트 계약

| 단계 | 주체 | 동작 |
|---|---|---|
| 1 | 앱 | 온디바이스 STT 텍스트를 `POST /v3/voice/intents`로 전송 |
| 2 | 서버 | `confidence < 0.7`이면 `needsConfirmation=true` + `confirmation.questions[]` 반환. 비어 있는 핵심 슬롯(workType/dateTime) 위주로 질문 생성 |
| 3 | 앱 | `confirmation.ttsPrompt`를 TTS로 읽고, `questions[].choices`를 **큰 글씨 + 아이콘 카드**로 표시(한 화면 2~3개 선택지) |
| 4 | 시니어 | 큰 버튼으로 선택(다중 질문은 순차) → 햅틱 피드백 |
| 5 | 앱 | 같은 `id`를 `confirmIntentId`로, 고른 값을 `resolvedSlots`로 재요청 |
| 6 | 서버 | 슬롯 머지, `confidence=1.0`, `needsConfirmation=false`로 갱신 후 최종 슬롯 반환 → 매칭(M4)으로 이어짐 |

**계약 규칙**

- 서버는 질문을 최대 2개로 제한(시니어 인지 부하 최소화). 나머지 비어 있는 슬롯은 매칭 단계 기본값/프로필로 보완.
- 각 `choice`는 `value`(머신값)·`label`(큰 글씨 한글)·`iconRef`(픽토그램 키)를 항상 포함.
- 클라이언트는 `iconRef`를 로컬 리소스로 매핑하며, 미지정 시 텍스트만 큰 글씨로 노출.

---

#### M3.9 시니어 앱 화면·컴포넌트 (접근성 필수)

| 컴포넌트 | 상세 |
|---|---|
| 중앙 대형 마이크 버튼 | 화면 중앙, 최소 200dp 원형. 누름→듣는 중(파형/펄스 애니메이션)→처리 중 3상태. 누를 때 햅틱(`HapticFeedbackConstants.LONG_PRESS`) |
| STT 결과 큰 글씨 확인 | 인식 텍스트를 최소 28sp(200% 글꼴 시 비례 확대)로 표시. "맞아요/다시 말할게요" 큰 버튼 2개 |
| TTS 안내 | 재확인 프롬프트·후보 안내를 음성 출력. `tts_enabled` 프로필 값 존중, 느린 발화 옵션 |
| 큰 글씨 선택지 재확인 | `confirmation.questions`를 아이콘+큰 글씨 카드로. 한 화면 2~3개, 세로 스택, 카드 높이 ≥ 88dp |
| 햅틱 | 녹음 시작/선택 확정/오류에 구분된 햅틱 패턴 |

**접근성 요구(FR-S-10)**

- 고대비 테마: 명암비 ≥ 4.5:1(본문), 큰 텍스트 ≥ 3:1.
- 200% 글꼴: 시스템 폰트 스케일 및 `SeniorProfile.font_scale` 반영, 레이아웃 깨짐 없이 스크롤 대응.
- TalkBack: 마이크 버튼 `contentDescription="말하기 버튼, 누르고 말하세요"`, 선택 카드 라벨/상태 안내, 포커스 순서 정의.
- 큰 터치 영역: 모든 인터랙티브 요소 ≥ 48dp, 주요 동작 버튼은 더 크게.

---

#### M3.10 음성 원본 비저장 구현 (TRD §9.1)

- 기본 경로: 앱이 온디바이스 STT로 변환한 **텍스트만** 서버로 전송한다. 오디오 바이트는 전송·저장하지 않는다. `voice_intent.audio_stored=FALSE`, `audio_ref=NULL`.
- 품질개선 동의(`audioConsent=true`): 별도 동의 레코드/플래그가 있을 때만, 앱이 오디오를 오브젝트 스토리지에 업로드하고 키를 서버에 전달 → `audio_stored=TRUE`, `audio_ref=<key>`. DB 제약 `chk_audio_ref_requires_consent`로 동의 없는 참조를 차단.
- 동의 저장본은 보존기간·삭제 정책을 적용하고, 접근 시 `AuditEvent` 기록(M9에서 전 구간 적용; M3는 생성 이벤트 훅만 노출).
- 로그 마스킹: `raw_text`는 개인정보 포함 가능 → 구조화 로그에 원문 미기록(해시/길이만).

---

#### M3.11 외부 의존성 Mock → 실연동 전략

| 의존성 | MVP 시작 | 실연동 전환 조건 |
|---|---|---|
| STT | 앱 온디바이스(`SpeechRecognizer`). 백엔드 `SttProvider`=NoOp | 사투리·소음 정확도 PoC(이슈 #5) 후 Cloud STT 폴백 주입 |
| TTS | 앱 온디바이스 TTS. 백엔드 `TtsProvider`=NoOp | 발음/속도 품질 이슈 시 Cloud TTS 주입 |
| NLU | `RuleBasedNluProvider`(사전+정규식) | 규칙 한계 도달 시 Cloud NLU를 동일 `NluProvider` 뒤로 교체/혼합 |

**원칙**: 모든 외부 연동은 NestJS provider 인터페이스 + 환경별 구현 주입. 슬롯 스키마와 재확인 계약은 Provider 교체와 무관하게 고정.

---

#### M3.12 테스트 케이스 (TRD §12 매핑)

| TRD §12 영역 | 케이스 | 기대 결과 |
|---|---|---|
| 음성(사투리) | "낼 아적에 가찹은 사과 따기 좀 찾아주이소" | `normalizeDialect` 후 `tomorrow/morning/near/harvest(apple)` 추출, `confidence ≥ 0.7` |
| 음성(저속 발화) | 토큰 사이 공백/늘임 "내~일 ... 오 전 ... 청소" | 공백 정규화 후 `cleaning` 추출, 시간/작업 슬롯 정상 |
| 음성(잡음) | 부분 인식 "...가까운 ... 일 찾아줘"(작업 누락) | `workType.code=null` → `needsConfirmation=true`, workType 질문 생성 |
| 음성(재확인) | 위 잡음 케이스에서 "수확" 선택 후 `confirmIntentId` 재요청 | 슬롯 머지, `confidence=1.0`, `needsConfirmation=false` |
| 음성(미인식) | "오늘 날씨 어때" | `intentType=unknown`, `confidence ≤ 0.2` |
| 접근성 | TalkBack으로 마이크/선택 카드 탐색 | 모든 요소 라벨·상태 음성 안내, 포커스 순서 정상 |
| 접근성 | 시스템 글꼴 200% + 고대비 | 레이아웃 깨짐 없음, 명암비 기준 충족, 터치 영역 ≥ 48dp |
| 보안 | `audioConsent=false`로 접수 | `audio_stored=FALSE`, `audio_ref=NULL`, 로그에 원문 미기록 |
| RBAC | `Employer` 토큰으로 호출 | 403 |

**단위 테스트 최소선**: `extractSlots`/`classifyIntent`/`computeConfidence`/`normalizeDialect`는 픽스처 기반 단위 테스트 필수. 재확인 머지 로직(`mergeSlots`)과 임계값 분기 경계(0.7)도 포함.

---

#### M3.13 완료 기준 (DoD) 체크리스트

- [ ] `voice_intent` 마이그레이션 적용(제약·인덱스·GIN 포함), `VoiceIntent`만 소유 정의(타 테이블 미재정의)
- [ ] `POST /v3/voice/intents` 인증·RBAC(`Senior`/`System`)·구조화 로그(원문 마스킹) 통과
- [ ] `ExtractedSlots` 스키마가 TRD §8.1 슬롯 5종(날짜/시간·작업·거리·작업강도·지급선호)을 모두 표현
- [ ] `NluProvider`/`SttProvider`/`TtsProvider` 인터페이스 + 규칙기반 NLU·NoOp STT/TTS Mock 구현
- [ ] `normalizeDialect` 사전 1차 버전 + 회귀 테스트 통과
- [ ] `confidence < 0.7` 재확인 흐름의 서버/클라이언트 계약 동작(질문 생성→선택→머지→확정)
- [ ] 시니어 앱: 대형 마이크 버튼·STT 큰 글씨 확인·TTS·햅틱 동작
- [ ] 접근성: 고대비·200% 글꼴·TalkBack·큰 터치 영역 검증
- [ ] 음성 원본 비저장(동의 시 제한 저장) 구현 및 DB 제약으로 강제
- [ ] 핵심 도메인 룰(슬롯 추출/분류/신뢰도/사투리/머지) 단위 테스트 존재
- [ ] 데모: "내일 오전 가까운 사과 작업 찾아줘" → 슬롯 JSON, 모호 케이스 재확인이 staging에서 동작
- [ ] FR-A-01 계측 포인트(슬롯 추출 성공률·재확인 발생률) 심음

### M4 — 자동 매칭 (Match, 시니어/구인자 앱)

**목표**: 음성 의도 또는 명시 조건으로 후보 1~3개가 2분 이내에 자동 산출·노출되고, 시니어 원터치 신청과 자동 확정까지 한 줄기로 관통한다. 이 마일스톤은 North Star("자동 근무 완료 건수")의 출발점이며 "단독 신청 완료율 ≥80%", "추천→확정 전환율 ≥40%", "신청→후보 제시 2분 이내" KPI 계측을 여기서부터 시작한다.

**선행 조건(의존성)**: M2(`Job`/`EmployerProfile`/`B2GProgram` + PostGIS 좌표·GiST 인덱스), M3(`VoiceIntent` 슬롯 추출), M1(인증·RBAC·`SeniorProfile`). 횡단 모듈인 **Trust/Risk(M7)**, **Welfare/Compliance(M6)**는 아직 구현 전이므로 본 마일스톤에서는 **포트 인터페이스(`TrustPort`/`WelfarePort`) 스텁**을 주입해 진행한다(M7/M6에서 실구현으로 교체).

**데모 산출물**: "내일 오전 가까운 사과 작업 찾아줘" → 슬롯 → 하드 필터 → 점수화 → 큰 카드 후보 1~2개(일당·시간·작업·통근·작업강도·지급일) → 원터치 신청(음성/햅틱) → 정원 충족 시 자동 확정 → 구인자 앱 "확정 인원" 반영 + 통근 계획·알림 이벤트 발행. staging에서 관통.

**FR 커버**: FR-S-03·04·05, FR-E-05, FR-A-02·03.

---

#### 1. 상세 작업 분해

1. **마이그레이션**: `MatchRecommendation`, `Application` 테이블 생성(아래 §3 DDL). `Job(work_date,status)`·`Application(job_id,senior_id)` 복합 인덱스 포함. PostGIS GiST 인덱스는 M2의 `Job.site_geog`를 재사용한다(여기서 재정의하지 않음).
2. **포트 정의**: `TrustPort`, `WelfarePort`, `MobilityEstimatePort`, `NotificationPort`, `EventBusPort`(§5) 인터페이스 선언. M4 범위에서는 **스텁 구현**(`StubTrustAdapter`/`StubWelfareAdapter`)을 DI로 주입.
3. **하드 필터 파이프라인**(§6): 시간 충돌·거리/통근 불가·작업 회피·복지 차단·신뢰 제한을 단일 후보 SQL + 후처리로 구현. PostGIS `ST_DWithin` 거리 컷오프 포함.
4. **점수 모델**(§7): `distance_score`/`work_fit_score`/`mobility_success_score`(1차 단순=거리+버퍼)/`schedule_fit_score`/`trust_score`/`welfare_safety_score` 6개 산출식과 가중합(TRD §8.2).
5. **후보 제한**: 점수 내림차순 정렬 후 상위 **1~3개**로 컷. 동점 시 `distance_score` → `trust_score` → `job_id` 순 타이브레이크.
6. **`POST /v3/match/auto-search`**: 시니어 자신/시스템이 조건으로 후보 조회. 결과는 `MatchRecommendation(status=shown)`으로 영속화하고 노출 시각 기록(KPI "후보 제시 시간").
7. **`POST /v3/jobs/{id}/apply`**: 시니어가 추천을 수락 → `Application(status=applied)` 생성, 해당 `MatchRecommendation.status=accepted`, `AuditEvent(신청)` 기록.
8. **`POST /v3/applications/{id}/confirm`**: 정원·중복·룰 재검증 후 `applied→confirmed` 전환. 확정 시 **이벤트 발행**(`application.confirmed`)으로 알림·통근 계획(M5) 트리거.
9. **`GET /v3/jobs/{id}/recommendations`**: 구인자가 추천 후보·확정 인원 현황 조회.
10. **정원 충족 확정 로직**: 공고 `headcount` 도달 시 `Job.status=filled` 전환 및 구인자에게 확정 알림 이벤트.
11. **시니어 앱**: 큰 카드 추천 UI + 원터치 신청 + TTS/햅틱 피드백(§8).
12. **구인자 앱**: 추천·확정 인원 화면, 정원 충족 알림 수신(§8).
13. **KPI 계측 포인트** 심기(§10).
14. **단위/통합 테스트**: 룰 경계값·점수·상태 전이·동시성(§11).

---

#### 2. 상태 머신 — `Application`

상태: `applied | confirmed | cancelled | no_show | completed`

```text
            apply()                confirm()             check-in 결여
   (none) ────────────> applied ───────────> confirmed ───────────────> no_show
                          │                    │                          (M5 판정)
                  cancel()│            cancel()│  completion verified
                          ▼                    ▼  (M5 WorkCompletionProof.verified)
                      cancelled            cancelled ───────────────────> completed
```

| from | to | 트리거 | 소유 마일스톤 |
|---|---|---|---|
| (none) | applied | `POST /v3/jobs/{id}/apply` | M4 |
| applied | confirmed | `POST /v3/applications/{id}/confirm`(정원·룰 통과) | M4 |
| applied | cancelled | 시니어 취소 / 미확정 만료 | M4 |
| confirmed | cancelled | 확정 후 취소(통근계획 취소 이벤트 발행) | M4(전이) / M5(후속) |
| confirmed | no_show | 출근 미확인 판정 | **M5** |
| confirmed | completed | `WorkCompletionProof.verified` | **M5** |

> M4는 `applied/confirmed/cancelled` 전이를 소유한다. `no_show/completed`로의 전이는 M5가 이벤트로 구동하지만, **상태 enum과 컬럼은 본 테이블에서 모두 정의**한다(타 모듈이 재정의하지 않음).

---

#### 3. 데이터 스키마 (이 마일스톤 소유 테이블)

소유 테이블은 `MatchRecommendation`, `Application` 둘뿐이다. `Job`, `SeniorProfile`, `EmployerProfile`, `B2GProgram`, `TrustScore`, `RiskSignal`, `WelfareRule`, `MobilityPlan`, `AuditEvent`는 **이름으로만 참조**하며 여기서 재정의하지 않는다.

```sql
-- MatchRecommendation: 후보 산출·노출·수락 이력 (KPI 계측 근거)
CREATE TABLE match_recommendation (
  id                BIGSERIAL PRIMARY KEY,
  job_id            BIGINT NOT NULL REFERENCES job(id) ON DELETE CASCADE,
  senior_id         BIGINT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  voice_intent_id   BIGINT NULL REFERENCES voice_intent(id), -- 음성 접수 추적(없으면 NULL=명시조건)
  score             NUMERIC(5,4) NOT NULL,          -- 0.0000~1.0000 가중합
  distance_score    NUMERIC(5,4) NOT NULL,
  work_fit_score    NUMERIC(5,4) NOT NULL,
  mobility_score    NUMERIC(5,4) NOT NULL,          -- = mobility_success_score
  schedule_score    NUMERIC(5,4) NOT NULL,
  trust_score       NUMERIC(5,4) NOT NULL,
  welfare_risk_score NUMERIC(5,4) NOT NULL,         -- = welfare_safety_score
  distance_m        INTEGER NOT NULL,               -- 산출 시점 직선/도로 거리(m)
  rank              SMALLINT NOT NULL,              -- 1~3
  status            VARCHAR(12) NOT NULL DEFAULT 'shown'
                    CHECK (status IN ('shown','accepted','expired')),
  shown_at          TIMESTAMPTZ NOT NULL DEFAULT now(), -- KPI: 후보 제시 시각
  expires_at        TIMESTAMPTZ NOT NULL,               -- 노출 만료(기본 +30분)
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_match_reco_senior_shown ON match_recommendation (senior_id, shown_at DESC);
CREATE INDEX idx_match_reco_job_status   ON match_recommendation (job_id, status);
CREATE UNIQUE INDEX uq_match_reco_active ON match_recommendation (job_id, senior_id)
  WHERE status IN ('shown','accepted'); -- 동일 (공고,시니어) 활성 추천 1건

-- Application: 신청·확정·근무 결과 상태
CREATE TABLE application (
  id            BIGSERIAL PRIMARY KEY,
  job_id        BIGINT NOT NULL REFERENCES job(id) ON DELETE RESTRICT,
  senior_id     BIGINT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  recommendation_id BIGINT NULL REFERENCES match_recommendation(id), -- 추천→신청 전환 추적
  status        VARCHAR(12) NOT NULL DEFAULT 'applied'
                CHECK (status IN ('applied','confirmed','cancelled','no_show','completed')),
  cancel_reason VARCHAR(40) NULL,            -- senior_cancel|expired|capacity_full|rule_block ...
  applied_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at  TIMESTAMPTZ NULL,
  closed_at     TIMESTAMPTZ NULL,            -- cancelled/no_show/completed 진입 시각
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- 동일 공고 동일 시니어 활성 신청 1건만 허용(중복 신청 차단)
CREATE UNIQUE INDEX uq_application_active ON application (job_id, senior_id)
  WHERE status IN ('applied','confirmed');
CREATE INDEX idx_application_job_status   ON application (job_id, status);
CREATE INDEX idx_application_senior       ON application (senior_id, status);
```

> 확정 인원 카운트는 `application WHERE status='confirmed'`로 산출한다. 정원 충족 판정은 트랜잭션 내 `SELECT ... FOR UPDATE`로 `Job` 행을 잠근 뒤 `count(confirmed) < headcount` 확인 → 동시 확정 초과를 차단한다.

---

#### 4. API 명세 (소유 엔드포인트만)

##### 4.1 `POST /v3/match/auto-search` — 자동 후보 조회

- **역할(RBAC)**: `Senior`(본인), `System`. 시니어는 본인 토큰의 senior_id만 조회 가능.
- **요청**

```json
{
  "voice_intent_id": 9012,
  "criteria": {
    "work_date": "2026-06-18",
    "time_window": "morning",
    "work_types": ["harvest_apple"],
    "max_distance_m": 8000,
    "needs_pickup": true,
    "avoid_heavy_lift": true
  },
  "limit": 2
}
```

> `voice_intent_id`가 있으면 그 슬롯을 기준값으로 쓰고, `criteria`는 덮어쓰기(override)다. 둘 다 없으면 `SeniorProfile` 기본 선호로 폴백.

- **응답 200**

```json
{
  "recommendations": [
    {
      "recommendation_id": 55001,
      "rank": 1,
      "job": {
        "job_id": 3301, "title": "사과 수확", "work_type": "harvest_apple",
        "wage_per_day": 90000, "work_date": "2026-06-18",
        "start_time": "07:00", "end_time": "12:00",
        "work_intensity": "low", "pickup_required": true,
        "payout_day": "2026-06-18", "distance_m": 3200
      },
      "score": 0.8132,
      "breakdown": {
        "distance_score": 0.84, "work_fit_score": 1.0, "mobility_score": 0.78,
        "schedule_score": 0.9, "trust_score": 0.7, "welfare_safety_score": 0.65
      },
      "expires_at": "2026-06-17T09:30:00+09:00"
    }
  ],
  "shown_at": "2026-06-17T09:00:00+09:00",
  "elapsed_ms": 640
}
```

- **상태코드**: 200(후보 0~3개), 400(잘못된 조건), 401/403(권한), 422(슬롯 해석 불가).
- 빈 결과도 200 + `recommendations: []`(하드 필터 전부 탈락). `AuditEvent(매칭 후보 제시)` 기록.

##### 4.2 `POST /v3/jobs/{id}/apply` — 후보 수락·신청

- **역할(RBAC)**: `Senior`(본인).
- **요청**

```json
{ "recommendation_id": 55001 }
```

- **응답 201**

```json
{ "application_id": 77001, "status": "applied", "job_id": 3301, "applied_at": "2026-06-17T09:01:10+09:00" }
```

- **상태코드**: 201(생성), 200(이미 동일 활성 신청 — 멱등 반환), 404(공고 없음), 409(정원 마감/공고 종료), 410(추천 만료 `expired`), 422(하드 필터 재검 탈락). 신청 시 `MatchRecommendation.status=accepted`, `AuditEvent(신청)` 기록.

##### 4.3 `POST /v3/applications/{id}/confirm` — 자동 확정 전환

- **역할(RBAC)**: `System`(자동 확정), `AgencyAdmin`(예외 수동 확정). 시니어 직접 호출 불가.
- **요청**

```json
{ "reason": "auto_capacity_rule" }
```

- **응답 200**

```json
{
  "application_id": 77001, "status": "confirmed",
  "confirmed_at": "2026-06-17T09:01:30+09:00",
  "job": { "job_id": 3301, "confirmed_count": 3, "headcount": 3, "job_status": "filled" }
}
```

- **상태코드**: 200(확정), 409(정원 초과로 확정 불가 → `cancelled(cancel_reason=capacity_full)`로 정리), 422(룰 재검 차단), 404. 확정 시 `application.confirmed` 이벤트 발행(알림·통근계획 트리거), `AuditEvent(확정)` 기록.

##### 4.4 `GET /v3/jobs/{id}/recommendations` — 구인자 추천/확정 현황

- **역할(RBAC)**: `Employer`(본인 공고), `AgencyAdmin`, `System`.
- **응답 200**

```json
{
  "job_id": 3301, "headcount": 3, "confirmed_count": 2, "applied_count": 1, "status": "matching",
  "candidates": [
    { "senior_masked_name": "김O자", "rank": 1, "score": 0.81, "application_status": "confirmed",
      "distance_m": 3200, "trust_band": "high" }
  ]
}
```

- **상태코드**: 200, 403(타인 공고), 404. 시니어 개인정보는 마스킹(이름·연락처 비노출, `trust_band`로 추상화).

##### 4.5 `GET /v3/jobs/{id}/workers` — 공고별 근무자 목록 (출근·검증 상태)

- **파일**: `apps/backend/src/modules/match/match.controller.ts` (기존 `jobs/:id/recommendations` 핸들러 옆에 추가).
- **역할(RBAC)**: `@Roles('employer','agency_admin','system')`. `employer`는 본인 공고만 — `recommendations` 의 `assertVisible` 패턴 재사용; 타인 공고 `employer`는 `403`.
- **필터**: `Application.status IN ('confirmed', 'completed', 'no_show')`.
- **정렬**: `confirmedAt ASC`.
- **PII 정책**: 시니어 실명·연락처 절대 비노출. `masking.maskKoreanName(user.name)`으로 마스킹("김○○" 형식). `verificationScore`, `proofStatus`만 수치로 노출.
- **응답 200**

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
    },
    {
      "applicationId": "b2c3d4e5-...",
      "seniorMaskedName": "박○○",
      "applicationStatus": "confirmed",
      "proofStatus": null,
      "verificationScore": null,
      "confirmedAt": "2026-06-17T06:52:00+09:00"
    }
  ]
}
```

- **`JobWorker` DTO**:

```typescript
// apps/backend/src/modules/match/dto/job-worker.dto.ts
export class JobWorkerDto {
  applicationId: string;              // UUID
  seniorMaskedName: string;           // masking.maskKoreanName(user.name)
  applicationStatus: ApplicationStatus;
  proofStatus: ProofStatus | null;    // WorkCompletionProof 존재 시, 없으면 null
  verificationScore: number | null;   // WorkCompletionProof.verificationScore, 없으면 null
  confirmedAt: string | null;         // ISO 8601 또는 null
}
```

- **서비스 구현**: `match.controller.ts`에 신규 라우트 추가. 서비스 메서드는 `RecommendationsService` 형제 메서드 또는 `WorkersService`로 분리. 쿼리는 Application LEFT JOIN WorkCompletionProof + User 조인으로 단일 쿼리 처리.
- **프론트 API 클라이언트** (`apps/employer-web/src/lib/api.ts`):

```typescript
export interface JobSummary {
  id: string; title: string; workType: JobWorkType;
  workDate: string; startTime: string; endTime: string;
  status: JobStatus; headcount: number;
  confirmedCount: number; appliedCount: number;
}
export async function listMyJobs(): Promise<{ jobs: JobSummary[] }> {
  // GET /v3/jobs/mine, { auth: true }
}

export interface JobWorker {
  applicationId: string; seniorMaskedName: string;
  applicationStatus: ApplicationStatus;
  proofStatus: ProofStatus | null;
  verificationScore: number | null;
  confirmedAt: string | null;
}
export async function getJobWorkers(jobId: string): Promise<{
  jobId: string; headcount: number; confirmedCount: number; workers: JobWorker[];
}> {
  // GET /v3/jobs/{jobId}/workers, { auth: true }
}
// ProofStatus·ApplicationStatus·JobWorkType·JobStatus는 api.ts 기존 정의 재사용
```

- **상태코드**: `200`, `401`, `403`(타인 공고), `404`(공고 없음).

---

#### 5. 백엔드 모듈/파일 구조 (NestJS) 및 핵심 인터페이스

```text
src/match/
  match.module.ts
  match.controller.ts          # 4.1 auto-search, 4.4 recommendations
  application.controller.ts     # 4.2 apply, 4.3 confirm
  match.service.ts              # 후보 산출 오케스트레이션
  application.service.ts        # 신청·확정 상태 전이(트랜잭션)
  scoring/
    scoring.service.ts          # §7 점수 산출
    hard-filter.service.ts      # §6 하드 필터 파이프라인(SQL)
  dto/
    auto-search.dto.ts
    apply.dto.ts
    confirm.dto.ts
  entities/
    match-recommendation.entity.ts
    application.entity.ts
  ports/
    trust.port.ts               # M7 소유 → 스텁 주입
    welfare.port.ts             # M6 소유 → 스텁 주입
    mobility-estimate.port.ts   # M5 통근거리 추정 → 1차 단순모델
    notification.port.ts
    event-bus.port.ts
  adapters/
    stub-trust.adapter.ts
    stub-welfare.adapter.ts
```

핵심 시그니처(TypeScript):

```typescript
// ports/trust.port.ts  (M7 소유 — 본 마일스톤은 스텁)
export interface TrustSnapshot {
  score: number;        // 0..1 정규화
  band: 'low' | 'mid' | 'high';
  isRestricted: boolean; // 정책상 일시 제한 → 하드 블록
}
export interface TrustPort {
  getSnapshot(seniorId: number): Promise<TrustSnapshot>;
}

// ports/welfare.port.ts  (M6 소유 — 본 마일스톤은 스텁)
export interface WelfareSnapshot {
  safetyScore: number;   // 0..1 (높을수록 안전)
  isBlocked: boolean;    // 복지 위험 차단 상태 → 하드 블록
  ruleVersion: string;
}
export interface WelfarePort {
  getSnapshot(seniorId: number, job: JobView): Promise<WelfareSnapshot>;
}

// ports/mobility-estimate.port.ts  (M5 정밀화 전 1차 단순 모델)
export interface MobilityEstimatePort {
  estimate(input: {
    homeLat: number; homeLng: number;
    siteLat: number; siteLng: number;
    pickupRequired: boolean; startTime: string;
  }): Promise<{ distanceM: number; reachable: boolean }>;
}

// ports/event-bus.port.ts
export interface EventBusPort {
  publish(event: 'application.confirmed' | 'application.cancelled' | 'job.filled',
          payload: Record<string, unknown>): Promise<void>;
}

// match.service.ts
export interface AutoSearchResult {
  recommendations: ScoredCandidate[];
  shownAt: Date;
  elapsedMs: number;
}
export class MatchService {
  async autoSearch(seniorId: number, dto: AutoSearchDto): Promise<AutoSearchResult>;
}
```

스텁 기본값(M4): `StubTrustAdapter`는 `{score:0.7, band:'mid', isRestricted:false}`, `StubWelfareAdapter`는 `{safetyScore:0.65, isBlocked:false, ruleVersion:'stub-2026'}`를 반환. 테스트에서는 경계값을 주입해 하드 블록/점수 분기를 검증한다.

---

#### 6. 핵심 로직 — 하드 필터 파이프라인

TRD §4.2/§8.2의 하드 블록 5종을 **SQL 1차 필터 + 포트 후처리**로 구현한다. 거리는 PostGIS로 DB에서 컷한다.

```sql
-- 1차 후보 SQL: 날짜/시간·거리·작업회피·정원·상태를 DB에서 거른다.
-- :senior_geog = ST_SetSRID(ST_MakePoint(home_lng, home_lat),4326)::geography
SELECT j.id AS job_id, j.work_type, j.wage_per_day, j.work_date,
       j.start_time, j.end_time, j.headcount, j.pickup_required,
       j.work_intensity, j.accessibility_tags,
       ST_Distance(j.site_geog, :senior_geog)::int AS distance_m
FROM job j
WHERE j.status IN ('open','matching')
  AND j.work_date = :work_date
  -- (a) 거리/통근 1차 컷: 픽업 없으면 반경 R1, 픽업 있으면 R2(넓게)
  AND ST_DWithin(j.site_geog, :senior_geog, :max_distance_m)
  -- (b) 작업 회피조건: 시니어 avoid_work_types와 교집합 없음
  AND NOT (j.work_type = ANY(:avoid_work_types))
  -- (c) 시간 충돌: 같은 날 이미 confirmed/applied 인 공고와 시간대 겹침 제외
  AND NOT EXISTS (
    SELECT 1 FROM application a JOIN job j2 ON j2.id = a.job_id
    WHERE a.senior_id = :senior_id
      AND a.status IN ('applied','confirmed')
      AND j2.work_date = j.work_date
      AND tsrange(j2.start_time, j2.end_time) && tsrange(j.start_time, j.end_time)
  )
  -- (d) 정원 여석: confirmed 인원 < headcount
  AND (SELECT count(*) FROM application a3
       WHERE a3.job_id = j.id AND a3.status = 'confirmed') < j.headcount
ORDER BY distance_m ASC
LIMIT 50; -- 점수화 후보 풀(이후 포트 후처리 + 스코어링 → 상위 1~3)
```

```typescript
// hard-filter.service.ts — 포트 후처리(복지 차단·신뢰 제한·통근 도달 불가)
async filter(seniorId: number, rows: JobView[]): Promise<JobView[]> {
  const trust = await this.trust.getSnapshot(seniorId);          // 신뢰 제한
  if (trust.isRestricted) return [];                              // 정책상 일시 제한 → 전면 차단
  const out: JobView[] = [];
  for (const j of rows) {
    const welfare = await this.welfare.getSnapshot(seniorId, j);  // 복지 차단
    if (welfare.isBlocked) continue;
    const mob = await this.mobility.estimate({ ...this.homeOf(seniorId), ...j }); // 통근 불가
    if (!mob.reachable) continue;
    out.push({ ...j, _welfare: welfare, _trust: trust, _mobility: mob });
  }
  return out;
}
```

| 하드 블록 | 구현 위치 | 차단 기준 |
|---|---|---|
| 시간 충돌 | SQL (c) `tsrange && ` | 같은 날 활성 신청과 시간대 중첩 |
| 거리/통근 불가 | SQL (a) `ST_DWithin` + 포트 `reachable=false` | 픽업無 반경 초과 / 통근 추정 도달 불가 |
| 작업 회피 | SQL (b) | `work_type ∈ avoid_work_types` |
| 복지 차단 | `WelfarePort.isBlocked` | M6 룰 차단 상태 |
| 신뢰 제한 | `TrustPort.isRestricted` | M7 정책 일시 제한 |

---

#### 7. 핵심 로직 — 점수 모델 (TRD §8.2)

```typescript
// scoring.service.ts
const W = { distance: 0.25, work_fit: 0.20, mobility: 0.20,
            schedule: 0.15, trust: 0.10, welfare: 0.10 } as const;

export function totalScore(b: ScoreBreakdown): number {
  return +(W.distance * b.distance_score
         + W.work_fit * b.work_fit_score
         + W.mobility * b.mobility_success_score
         + W.schedule * b.schedule_fit_score
         + W.trust    * b.trust_score
         + W.welfare  * b.welfare_safety_score).toFixed(4);
}

// 0..1, 거리 클수록 감소. D_MAX=10km 기준 선형 감쇠(반경 밖=0)
export function distanceScore(distanceM: number, dMax = 10000): number {
  return clamp01(1 - distanceM / dMax);
}

// 작업 적합: 회피 작업이면 0(하드필터에서 이미 제외), 선호 일치 1.0, 무관 0.6
export function workFitScore(jobType: string, prefs: string[], avoid: string[]): number {
  if (avoid.includes(jobType)) return 0;
  if (prefs.includes(jobType)) return 1.0;
  return 0.6;
}

// 통근 성공 1차 단순 모델 = 거리 기반 + 픽업 버퍼 보정 (M5에서 날씨·이력·차량용량 추가)
export function mobilitySuccessScore(distanceM: number, pickupRequired: boolean): number {
  const base = clamp01(1 - distanceM / 15000);          // 픽업 가용 반경 15km 가정
  const buffer = pickupRequired ? 0.15 : 0.0;            // 픽업 제공 시 도달 안정성 가산
  return clamp01(base + buffer);
}

// 시간대 적합: 요청 time_window와 공고 시작시각 매칭(오전/오후/무관)
export function scheduleFitScore(window: TimeWindow, startTime: string): number {
  if (window === 'any') return 0.8;
  const h = parseInt(startTime.slice(0, 2), 10);
  const inMorning = h < 12;
  return (window === 'morning' ? inMorning : !inMorning) ? 1.0 : 0.4;
}

// 신뢰: TrustPort 정규화 점수 그대로(스텁 0.7). M7 교체 시 구성요소 합산.
export const trustScore = (t: TrustSnapshot): number => clamp01(t.score);

// 복지 안전: WelfarePort safetyScore(스텁 0.65). M6 교체 시 룰 기반.
export const welfareSafetyScore = (w: WelfareSnapshot): number => clamp01(w.safetyScore);

function clamp01(x: number): number { return Math.max(0, Math.min(1, x)); }
```

점수화 후 `totalScore` 내림차순 정렬 → 상위 `min(limit, 3)`개를 `rank` 1~3으로 부여하고 `MatchRecommendation`에 `status='shown'`으로 저장. 타이브레이크: `distance_score` → `trust_score` → `job_id`.

---

#### 8. 클라이언트 화면·컴포넌트

##### 8.1 시니어 앱 (Kotlin/Compose) — 큰 카드 추천 + 원터치 신청

- **추천 카드(`BigJobCard`)**: 화면 1개당 카드 1장(최대 좌우 스와이프 2~3장). 노출 정보 6종: **일당 / 근무 시간 / 작업 / 통근(픽업 여부·거리) / 작업 강도 / 지급일**. 글꼴 배율은 `SeniorProfile.font_scale` 반영.
- **원터치 신청**: 카드 하단 풀폭 대형 버튼("이 일 신청하기"). 탭 → `POST /v3/jobs/{id}/apply` → 성공 시 **TTS 음성 안내**("신청이 완료되었어요. 확정되면 다시 알려드릴게요") + **햅틱 성공 패턴**.
- **접근성(필수)**: TalkBack 콘텐츠 디스크립션(카드 전체를 한 문장으로 읽기), 200% 글꼴 깨짐 없음, 고대비, 최소 터치 영역 48dp(대형 버튼 권장 64dp+), TTS on/off 존중.
- **빈 결과 UX**: 후보 0개면 "지금은 가까운 일이 없어요" + 음성 안내 + 조건 완화 제안(거리 넓히기).

##### 8.2 구인자 앱 (Kotlin/Compose) — 추천·확정 인원 화면

- **공고 상세 내 "추천/확정 인원" 섹션**: `GET /v3/jobs/{id}/recommendations`. 정원 진행바(`confirmed_count / headcount`), 후보 리스트(마스킹 이름·거리·신뢰 밴드·상태 배지).
- **정원 충족 알림**: `job.filled` 이벤트 → 푸시("3명 인원이 모두 확정되었습니다").
- **접근성**: 큰 글씨 옵션 제공(구인자도 시니어 연령대 가정).

---

#### 9. 외부/타 모듈 의존 — Mock/스텁 → 실연동 전략

| 의존 | M4 처리 | 실연동/교체 시점 |
|---|---|---|
| Trust 점수·제한 (`TrustPort`) | `StubTrustAdapter`(고정값) | **M7** 신뢰 엔진에서 실구현 주입 |
| Welfare 차단·안전 (`WelfarePort`) | `StubWelfareAdapter`(고정값) | **M6** 복지 룰 엔진에서 실구현 주입 |
| 통근 추정 (`MobilityEstimatePort`) | 거리+버퍼 1차 단순 모델 | **M5**에서 이력·날씨·차량용량 반영 정밀화 |
| 통근 계획 생성 | `application.confirmed` 이벤트만 발행 | **M5** `MobilityPlan` 생성 구독 |
| 알림 (`NotificationPort`) | 이벤트 발행 + 로그 Mock | M5/M7 실제 푸시(FCM) 연동 |

> 원칙: 포트 인터페이스는 M4에서 고정. M5/M6/M7은 **어댑터만 교체**하며 `MatchService`/`ScoringService` 본문은 수정하지 않는다.

---

#### 10. KPI 계측 포인트

| KPI(PRD §3.4) | 계측 위치 | 산식 |
|---|---|---|
| 시니어 단독 신청 완료율 ≥80% | `auto-search` 호출 → `apply` 201 | (단독 흐름 신청 완료 수 / auto-search 세션 수) |
| 추천→확정 전환율 ≥40% | `MatchRecommendation.status=accepted` → `Application.status=confirmed` | (확정 수 / shown 추천 수) |
| 신청→후보 제시 2분 이내 | `auto-search` `elapsed_ms` + `shown_at - intent.created_at` | p95 < 120000ms |

OpenTelemetry 스팬: `match.auto_search`(속성: `senior_id`, `candidate_count`, `elapsed_ms`), `application.apply`, `application.confirm`. `MatchRecommendation.shown_at`/`Application.confirmed_at`로 전환 퍼널을 M8 대시보드가 집계.

---

#### 11. 테스트 케이스 (TRD §12 "매칭: 거리·시간·작업강도·통근·복지 룰 경계값" 매핑)

| # | 영역 | 케이스 | 기대 |
|---|---|---|---|
| T1 | 거리 경계 | 픽업無, `distance = max_distance_m ± 1m` | 경계 이내 후보 포함, 초과 제외 |
| T2 | 거리 점수 | `distance=0` / `=dMax` / `>dMax` | `distance_score` = 1.0 / 0.0 / 0.0(clamp) |
| T3 | 시간 충돌 | 같은 날 07:00–12:00 confirmed 보유 + 새 공고 11:00–15:00 | `tsrange &&` 충돌 → 후보 제외 |
| T4 | 시간 비충돌 | 위와 동일하나 새 공고 12:00–16:00 | 후보 포함 |
| T5 | 작업 회피 | `avoid_work_types`에 `harvest_apple` 포함 | 해당 공고 제외, `work_fit_score=0` 미발생(이미 컷) |
| T6 | 복지 차단 | `WelfarePort.isBlocked=true` | 후보 전면 제외 |
| T7 | 신뢰 제한 | `TrustPort.isRestricted=true` | auto-search 결과 `[]` |
| T8 | 통근 단순모델 | 픽업有 vs 無 동일 거리 | 픽업有가 `mobility_success_score` +0.15 |
| T9 | 정원 동시성 | headcount=1, 두 confirm 동시 호출 | 1건 200, 1건 409 + `cancel_reason=capacity_full` |
| T10 | 중복 신청 | 동일 공고 apply 2회 | 2번째 200(멱등, 새 Application 미생성) |
| T11 | 추천 만료 | `expires_at` 경과 후 apply | 410 Gone |
| T12 | 상위 제한 | 적격 후보 10건, `limit=2` | 응답 2건, `rank` 1·2, 점수 내림차순 |
| T13 | 가중합 정확도 | 알려진 breakdown 입력 | `totalScore` = Σ(가중치×점수) ±0.0001 |
| T14 | 상태 전이 | applied→confirmed→(M5)completed 경로 / 비허용 전이 거부 | 비허용 전이 422 |
| T15 | RBAC | 시니어가 `confirm` 직접 호출 | 403 |
| T16 | KPI 시각 | auto-search 후 `shown_at` 기록, intent와의 간격 | < 120s 보장 검증 |

---

#### 12. 완료 기준 (DoD) 체크리스트

- [ ] `match_recommendation`, `application` 마이그레이션 적용(유니크/체크/인덱스 포함)
- [ ] `POST /v3/match/auto-search`가 인증·RBAC·구조화 로그 통과, p95 2분 이내 후보 제시
- [ ] 하드 필터 5종(시간·거리/통근·작업회피·복지·신뢰) SQL+포트로 동작
- [ ] 점수 모델 6항목 + 가중합 단위 테스트 통과(T2·T8·T13)
- [ ] `apply`/`confirm` 상태 머신 전이 및 정원 동시성·중복·만료 처리(T9·T10·T11)
- [ ] `GET /v3/jobs/{id}/recommendations` 구인자 마스킹 응답
- [ ] `TrustPort`/`WelfarePort`/`MobilityEstimatePort`가 인터페이스 뒤 스텁으로 주입, M6/M7/M5 교체 가능
- [ ] 확정 시 `application.confirmed`/`job.filled` 이벤트 발행(알림·통근계획 트리거 지점)
- [ ] 시니어 앱 큰 카드(6정보)+원터치+TTS/햅틱, 접근성(TalkBack·200%·고대비·48dp+) 검증
- [ ] 구인자 앱 추천/확정 인원 화면 + 정원 충족 알림 수신
- [ ] `AuditEvent`에 신청·매칭 후보 제시·확정 기록
- [ ] KPI 3종(단독 신청 완료율·추천→확정 전환율·후보 제시 2분) 계측 포인트 심김
- [ ] 데모: "음성 접수 → 후보 카드 → 원터치 신청 → 확정"이 staging에서 관통
- [ ] `GET /v3/me/applications` — `ScheduleService`(또는 `RecommendationsService` 형제 메서드): `application.findMany(seniorId=actor.id, status IN ['applied','confirmed'])` → jobId 배치 조회 1회 → 메모리 매핑 → `ScheduleItem[]` 반환. N+1 금지. `schedule.controller.ts`(`@Controller('me/applications')`) 신규, `MatchModule`에 등록, `@Roles('senior')`.
- [ ] `POST /v3/applications/{id}/cancel` — `ApplicationService.cancel(actor, id, reason?)`: 404/403/`decideApplicationTransition` noop(멱등 200)/illegal(409)/ok(status=cancelled, cancelReason='senior_cancel', closedAt=now, AuditEvent, 이벤트 발행 선택). `application.controller.ts`에 라우트 추가. `@Roles('senior')`. Body DTO `CancelApplicationDto({ reason?: string })`.
- [ ] `apps/senior-web/src/lib/api.ts` — `ScheduleItem` 인터페이스, `listMySchedule()`, `cancelApplication()` 추가(기존 `ApplicationStatus`·`MatchWorkType` 타입 재사용).
- [ ] 단위 테스트: `/me/applications` 본인 필터·N+1 방지·정렬 / `cancel` 상태 전이(applied→cancelled, confirmed→cancelled, noop, illegal 4케이스) / 본인 아님 403 / 취소 후 AuditEvent 기록.

### M5 — 통근·출근 자동 확인 (Mobility / Attendance)

**목표**: 픽업 계획 → 탑승 → 도착 → 출근/퇴근이 전자 이벤트로 자동 기록되고, 다중 신호를 결합한 출근 검증 점수로 `WorkCompletionProof`가 자동 판정되며, verified 시 후속(신뢰/지급) 이벤트가 발행된다. 미탑승·지연은 위험 이벤트로 잡혀 대체 후보 탐색을 트리거한다.

**선행 조건(의존성)**: M4 (`Application`이 `confirmed` 상태로 존재해야 통근 계획을 생성할 수 있음). 횡단 의존으로 Audit(이벤트 기록), Notification(픽업/탑승/출근 알림), Trust/Risk·Match(대체 후보 탐색·신뢰 갱신), Payout(verified 후속)은 **인터페이스(Port)로만 주입**하고 본 마일스톤에서는 스텁/Mock으로 시작한다.

**데모 산출물**: QR 탑승 → 지오펜스 도착 → 출근 → 구인자 전자확인 → `WorkCompletionProof.verified` 생성 → (스텁) 지급 이벤트 발행 로그 확인. 추가로 QR 누락 경계 케이스 데모 — 지오펜스+시간대+구인자확인이면 `pending_auto_retry`(§10 T3), 지오펜스 경계(0.5)+시간대만이면 `rejected_or_no_show`(§10 T4). *(2026-12-06 정정 — 같은 문서 §10 T3/T4 표와 어긋나던 서술, LOG D26)*

**FR 커버**: FR-S-06·07, FR-E-06, FR-A-04(S)·05
**TRD 매핑**: §4.3 통근 자동 확인, §4.4 출근·근무 완료, §8.3 통근 성공 확률, §8.4 출근 검증 점수, §10.1 통근/출근 검증 실패, §12 통근·출근.

> **격리 포인트**: QR+GPS 조합 먼저 구현. NFC/BLE는 현장 정확도 PoC(미해결 이슈 #4) 결과 반영 후 추가. 탑승/출근 검증의 신호 가중치는 코드 상수가 아니라 주입 가능한 설정으로 두어 PoC 결과로 재조정 가능하게 한다.

---

#### 1. 상세 작업 분해

1. **마이그레이션**: `MobilityPlan` → `BoardingEvent` → `AttendanceEvent` → `WorkCompletionProof` 순으로 테이블 생성(아래 §3 DDL). 좌표 컬럼은 PostGIS `geography(Point,4326)` + GiST 인덱스로 함께 잡는다.
2. **MobilityPlan 생성 훅**: `Application` 확정(M4) 시 도메인 이벤트를 구독해 `MobilityPlan(status=planned)`을 생성한다. 픽업 좌표·시간·차량·`route_seq`는 M4/Match가 제공하는 경로 결과(없으면 작업지 좌표 기반 단순 계획)로 채운다.
3. **탑승 토큰 발급기**: `GET /v3/applications/{id}/mobility-plan` 응답에 단기 서명 토큰(JWS)을 동봉한다(아래 §6.1). 시니어 앱은 이를 QR로 렌더링한다.
4. **탑승 이벤트 검증**: `POST /v3/boarding-events`에서 토큰 서명·만료·`application_id`·`mobility_plan_id` 일치 검증 → `BoardingEvent` 기록 → `MobilityPlan.status=boarding`.
5. **도착 판정**: 차량/단말 GPS가 작업지 지오펜스(`ST_DWithin`)에 진입하면 `MobilityPlan.status=arrived` 전환 및 도착 신호 기록.
6. **출근/퇴근 이벤트**: `POST /v3/attendance-events`로 `check_in`/`check_out`을 기록(method: qr|nfc|gps|employer_confirm). 시간대(time_window) 검증 신호를 함께 산출.
7. **구인자 전자확인**: `POST /v3/applications/{id}/completion-confirm`(구인자 RBAC)로 `employer_confirm` 신호를 입력 → `AttendanceEvent(method=employer_confirm)` 기록.
8. **출근 검증 점수 계산**: `check_in`/`check_out`이 모이고 구인자 확인 또는 시간 만료 시 §8.4 점수 함수로 `verification_score`를 산출 → 임계값 분기로 `WorkCompletionProof.status` 결정.
9. **후속 발행**: `verified` → Trust 갱신 Port + Payout 트리거 Port 호출(스텁). `pending_auto_retry` → 재평가 큐 등록. `rejected_or_no_show` → RiskSignal Port 발행.
10. **위험·대체 탐색**: 픽업 시간 + 버퍼 초과까지 `BoardingEvent` 없음 또는 `MobilityPlan` 지연 → `RiskSignal(type=mobility)` 발행 + Match 대체 후보 탐색 Port 호출(스텁).
11. **알림**: 픽업 N분 전, 탑승 확인, 도착, 출근/퇴근, 미탑승 경고를 Notification Port로 발송.
12. **앱 화면**: 시니어 앱(픽업 카드/탑승 QR/오늘 갈 일·준비물·귀가 안내), 구인자 앱(근무 완료 전자확인) 구현.
13. **테스트**: §10 신호 조합/지오펜스 오차/QR 누락/시간대 경계 단위·통합 테스트.

---

#### 2. 데이터 흐름(요약)

```text
Application(confirmed)
   └─(domain event)→ MobilityPlan(planned)  ──issue──> 탑승 JWS 토큰(QR)
                          │
        QR/NFC 스캔 → POST /boarding-events ─→ BoardingEvent ─→ MobilityPlan(boarding)
                          │
        차량/단말 GPS → ST_DWithin(작업지) ─→ MobilityPlan(arrived)  / 지연 시 RiskSignal+대체탐색
                          │
   작업지 QR·지오펜스 → POST /attendance-events(check_in) ─→ AttendanceEvent
   종료 시간대 → POST /attendance-events(check_out) 또는
                POST /applications/{id}/completion-confirm(employer_confirm)
                          │
        verification_score = 0.35*qr/nfc + 0.25*geofence + 0.20*time_window + 0.20*employer_confirm
                          │
        ≥0.75 verified → Trust 갱신 + Payout 트리거(Port)
        ≥0.45 pending_auto_retry → 재평가 큐
        그외   rejected_or_no_show → RiskSignal(attendance)
```

---

#### 3. 데이터 스키마 (이 마일스톤 소유 테이블)

> 다른 마일스톤 소유 테이블(`Application`, `Job`, `User/SeniorProfile/EmployerProfile`, `RiskSignal`, `Payout`, `TrustScore`, `AuditEvent`)은 **이름으로만 참조**하고 여기서 재정의하지 않는다. PostGIS 확장(`CREATE EXTENSION postgis`)은 M0/M2에서 활성화 완료 전제.

##### 3.1 공통 enum

```sql
CREATE TYPE mobility_status   AS ENUM ('planned','boarding','arrived','failed');
CREATE TYPE boarding_method   AS ENUM ('qr','nfc','gps','ble');
CREATE TYPE attendance_type   AS ENUM ('check_in','check_out');
CREATE TYPE attendance_method AS ENUM ('qr','nfc','gps','employer_confirm');
CREATE TYPE proof_status      AS ENUM ('pending','pending_auto_retry','verified','rejected_or_no_show');
```

> TRD §6 논리 모델은 `WorkCompletionProof.status[pending|verified|rejected]`로 단순 표기되어 있으나, §8.4 임계값 분기(verified / pending_auto_retry / rejected_or_no_show)를 1:1로 보존하기 위해 구현 enum을 위와 같이 확장한다. 외부 응답에서 `rejected_or_no_show`는 호환을 위해 `rejected`로도 노출 가능하도록 매핑 레이어를 둔다.

##### 3.2 MobilityPlan

```sql
CREATE TABLE mobility_plan (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id  UUID NOT NULL REFERENCES application(id),
  pickup_point    geography(Point,4326) NOT NULL,   -- pickup_point_lat/lng
  pickup_time     TIMESTAMPTZ NOT NULL,
  vehicle_ref     VARCHAR(64),                       -- 차량 식별(외부)
  route_seq       INT,                               -- 픽업 순번(다인 탑승)
  status          mobility_status NOT NULL DEFAULT 'planned',
  arrived_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_mobility_plan_application UNIQUE (application_id)
);
CREATE INDEX gix_mobility_plan_pickup ON mobility_plan USING GIST (pickup_point);
CREATE INDEX ix_mobility_plan_status  ON mobility_plan (status, pickup_time);
```

> `lat/lng`는 API 입출력에서는 분리된 숫자로 다루고, 저장은 단일 `geography(Point)` 컬럼으로 한다(거리/지오펜스 쿼리 최적화). 컬럼 표현이 필요하면 `ST_Y(pickup_point::geometry) AS lat`, `ST_X(...) AS lng`로 투영한다.

##### 3.3 BoardingEvent

```sql
CREATE TABLE boarding_event (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mobility_plan_id UUID NOT NULL REFERENCES mobility_plan(id),
  senior_id        UUID NOT NULL REFERENCES "user"(id),
  method           boarding_method NOT NULL,
  confidence       NUMERIC(4,3) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  event_time       TIMESTAMPTZ NOT NULL DEFAULT now(),
  geo              geography(Point,4326),            -- lat/lng (gps/ble 시)
  token_jti        VARCHAR(64),                      -- 사용된 탑승 토큰 jti(중복 방지)
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_boarding_plan ON boarding_event (mobility_plan_id, event_time);
CREATE UNIQUE INDEX uq_boarding_jti ON boarding_event (token_jti) WHERE token_jti IS NOT NULL;
```

##### 3.4 AttendanceEvent

```sql
CREATE TABLE attendance_event (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id  UUID NOT NULL REFERENCES application(id),
  type            attendance_type NOT NULL,
  method          attendance_method NOT NULL,
  confidence      NUMERIC(4,3) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  event_time      TIMESTAMPTZ NOT NULL DEFAULT now(),
  geo             geography(Point,4326),
  actor_id        UUID REFERENCES "user"(id),        -- employer_confirm 시 구인자
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_attendance_app ON attendance_event (application_id, type, event_time);
-- 같은 application에 대해 동일 type 중복 기록은 허용(재시도/다중신호), 점수 계산은 최신/최고 신뢰값 사용
```

##### 3.5 WorkCompletionProof

```sql
CREATE TABLE work_completion_proof (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id      UUID NOT NULL REFERENCES application(id),
  check_in_event_id   UUID REFERENCES attendance_event(id),
  check_out_event_id  UUID REFERENCES attendance_event(id),
  verification_score  NUMERIC(4,3) NOT NULL CHECK (verification_score >= 0 AND verification_score <= 1),
  qr_nfc_signal       NUMERIC(4,3) NOT NULL DEFAULT 0,
  geofence_signal     NUMERIC(4,3) NOT NULL DEFAULT 0,
  time_window_signal  NUMERIC(4,3) NOT NULL DEFAULT 0,
  employer_confirm_signal NUMERIC(4,3) NOT NULL DEFAULT 0,
  status              proof_status NOT NULL DEFAULT 'pending',
  rule_version        VARCHAR(32) NOT NULL DEFAULT 'attn-v1',  -- 가중치/임계값 버전
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_proof_application UNIQUE (application_id)  -- 1 신청 = 1 증빙
);
CREATE INDEX ix_proof_status ON work_completion_proof (status, created_at);
```

---

#### 4. API 명세 (소유 엔드포인트)

공통: 인증 JWT 필수, 응답은 `application/json`. RBAC는 TRD §9.2 기준. 모든 상태 변경 호출은 `AuditEvent` 기록(Audit Port).

##### 4.1 GET /v3/applications/{id}/mobility-plan

- **역할**: `senior`(본인 신청만), `agency_admin`(조회), `system`. 구인자는 불가.
- **설명**: 픽업 지점·시간·수단·순번과 탑승 QR용 단기 토큰 반환.

응답 200:

```json
{
  "applicationId": "a1b2...",
  "status": "planned",
  "pickup": { "lat": 36.4567, "lng": 127.1234, "time": "2026-06-18T07:30:00+09:00" },
  "vehicleRef": "VAN-03",
  "routeSeq": 2,
  "site": { "lat": 36.4602, "lng": 127.1301 },
  "boardingToken": "eyJhbGciOiJFUzI1NiIsImtpZCI6ImJyZC0yMDI2In0...",
  "boardingTokenExpiresAt": "2026-06-18T08:00:00+09:00",
  "prepNotes": ["모자", "물", "장갑"],
  "returnGuide": "작업 종료 후 같은 차량으로 귀가합니다."
}
```

- 403 권한 없음, 404 plan 미생성(아직 확정 직후), 401 미인증.

##### 4.2 POST /v3/boarding-events

- **역할**: `senior`(본인), `system`(차량 단말/게이트 대행). 
- **설명**: 탑승 토큰 검증 후 `BoardingEvent` 기록, `MobilityPlan.status=boarding` 전환.

요청:

```json
{
  "boardingToken": "eyJhbGciOiJFUzI1Ni...",
  "method": "qr",
  "geo": { "lat": 36.4567, "lng": 127.1233 },
  "clientEventTime": "2026-06-18T07:31:12+09:00"
}
```

응답 201:

```json
{
  "boardingEventId": "be-001",
  "mobilityPlanId": "mp-001",
  "method": "qr",
  "confidence": 0.95,
  "mobilityStatus": "boarding",
  "eventTime": "2026-06-18T07:31:12+09:00"
}
```

- 400 토큰 형식 오류, 401 서명 불일치, 409 토큰 jti 재사용(중복 탑승), 410 토큰 만료, 422 method 미지원(NFC/BLE PoC 전).

##### 4.3 POST /v3/attendance-events

- **역할**: `senior`(qr/nfc/gps 본인), `system`(지오펜스 자동), `employer`(employer_confirm 한정). 
- **설명**: 출근/퇴근 이벤트 기록. 기록 후 검증 점수 재계산을 비동기 트리거.

요청(시니어 QR 출근):

```json
{
  "applicationId": "a1b2...",
  "type": "check_in",
  "method": "qr",
  "siteToken": "eyJ...site-scoped...",
  "geo": { "lat": 36.4601, "lng": 127.1300 },
  "clientEventTime": "2026-06-18T08:02:00+09:00"
}
```

응답 201:

```json
{
  "attendanceEventId": "ae-010",
  "applicationId": "a1b2...",
  "type": "check_in",
  "method": "qr",
  "confidence": 0.95,
  "geofenceInside": true,
  "timeWindowOk": true
}
```

- 400 검증 실패, 403 역할/대상 불일치, 409 동일 type 중복(정책상 허용 시 200 갱신), 422 미지원 method.

##### 4.4 POST /v3/applications/{id}/completion-confirm (구인자 전자확인)

- **역할**: `employer`(해당 공고 소유자만). 
- **설명**: 구인자가 근무 완료를 전자확인 → `AttendanceEvent(method=employer_confirm, type=check_out)` 기록 + 검증 점수 재계산.

요청:

```json
{ "confirmed": true, "note": "정상 근무 완료", "clientEventTime": "2026-06-18T17:05:00+09:00" }
```

응답 200:

```json
{
  "applicationId": "a1b2...",
  "employerConfirmRecorded": true,
  "proof": {
    "verificationScore": 0.95,
    "status": "verified",
    "signals": { "qrNfc": 1.0, "geofence": 1.0, "timeWindow": 1.0, "employerConfirm": 1.0 }
  }
}
```

- 403 공고 소유자 아님, 404 신청/공고 없음, 409 이미 확인됨(멱등 200 반환).

##### 4.5 GET /v3/applications/{id}/completion-proof

- **역할**: `senior`(본인), `employer`(해당 공고), `agency_admin`, `system`.
- **설명**: 근무 완료 증빙과 신호 분해·상태 조회.

응답 200:

```json
{
  "applicationId": "a1b2...",
  "status": "verified",
  "verificationScore": 0.95,
  "signals": { "qrNfc": 1.0, "geofence": 1.0, "timeWindow": 1.0, "employerConfirm": 1.0 },
  "checkInEventId": "ae-010",
  "checkOutEventId": "ae-021",
  "ruleVersion": "attn-v1",
  "createdAt": "2026-06-18T17:05:01+09:00"
}
```

- 404 증빙 미생성(아직 검증 전).

##### 4.6 상태코드·RBAC 요약

| 엔드포인트 | 메서드 | 허용 역할 | 주요 상태코드 |
|---|---|---|---|
| `/v3/applications/{id}/mobility-plan` | GET | senior(본인)·agency_admin·system | 200/401/403/404 |
| `/v3/boarding-events` | POST | senior(본인)·system | 201/400/401/409/410/422 |
| `/v3/attendance-events` | POST | senior·employer(confirm 한정)·system | 201/400/403/409/422 |
| `/v3/applications/{id}/completion-confirm` | POST | employer(소유자) | 200/403/404/409 |
| `/v3/applications/{id}/completion-proof` | GET | senior·employer·agency_admin·system | 200/401/403/404 |

---

#### 5. 백엔드 모듈/파일 구조 (NestJS)

```text
src/modules/mobility/
  mobility.module.ts
  mobility.controller.ts            # GET mobility-plan, POST boarding-events
  mobility.service.ts               # plan 생성/전이, 탑승 검증, 지오펜스 도착
  boarding-token.service.ts         # JWS 발급/검증
  dto/
    mobility-plan.response.dto.ts
    create-boarding-event.dto.ts
  entities/
    mobility-plan.entity.ts
    boarding-event.entity.ts
  ports/
    match-fallback.port.ts          # 대체 후보 탐색(주입)
    notification.port.ts            # 알림(주입)

src/modules/attendance/
  attendance.module.ts
  attendance.controller.ts          # POST attendance-events, completion-confirm, GET completion-proof
  attendance.service.ts             # 이벤트 기록, 신호 산출
  verification.service.ts           # 출근 검증 점수 계산 + 임계값 분기
  geofence.service.ts               # PostGIS ST_DWithin 판정
  site-token.service.ts             # 작업지 QR 토큰 검증
  dto/
    create-attendance-event.dto.ts
    completion-confirm.dto.ts
    completion-proof.response.dto.ts
  entities/
    attendance-event.entity.ts
    work-completion-proof.entity.ts
  ports/
    trust-update.port.ts            # verified 시 신뢰 갱신(주입)
    payout-trigger.port.ts          # verified 시 지급 트리거(주입)
    audit.port.ts
```

핵심 인터페이스 시그니처:

```typescript
// 신호 입력(0~1 정규화)
export interface VerificationSignals {
  qrNfc: number;          // 0.35 가중
  geofence: number;       // 0.25
  timeWindow: number;     // 0.20
  employerConfirm: number;// 0.20
}

export interface VerificationConfig {
  weights: { qrNfc: number; geofence: number; timeWindow: number; employerConfirm: number };
  verifiedThreshold: number;     // 0.75
  pendingThreshold: number;      // 0.45
  ruleVersion: string;           // 'attn-v1'
}

export interface VerificationResult {
  score: number;
  status: 'verified' | 'pending_auto_retry' | 'rejected_or_no_show';
}

// 외부/타 모듈 의존은 Port로 주입 (스텁→실연동)
export interface PayoutTriggerPort {
  triggerForCompletion(applicationId: string, proofId: string): Promise<void>;
}
export interface TrustUpdatePort {
  onWorkCompleted(seniorId: string, applicationId: string, score: number): Promise<void>;
}
export interface MatchFallbackPort {
  searchAlternates(applicationId: string, reason: 'no_boarding' | 'delay'): Promise<void>;
}
export interface NotificationPort {
  send(userId: string, kind: string, payload: Record<string, unknown>): Promise<void>;
}

// 토큰
export interface BoardingTokenService {
  issue(applicationId: string, mobilityPlanId: string, seniorId: string): { token: string; jti: string; expiresAt: string };
  verify(token: string): { applicationId: string; mobilityPlanId: string; seniorId: string; jti: string };
}
```

---

#### 6. 핵심 로직 / 알고리즘

##### 6.1 QR/NFC 탑승 토큰 발급·검증 설계

- **포맷**: JWS(JWT) compact, 서명 알고리즘 `ES256`(서버 보유 비공개키, kid 회전). NFC는 동일 페이로드를 NDEF로 기록(PoC 후).
- **클레임**:

```json
{
  "iss": "tmse-mobility",
  "sub": "<seniorId>",
  "aud": "boarding",
  "app": "<applicationId>",
  "mp":  "<mobilityPlanId>",
  "jti": "<uuid>",
  "iat": 1718660000,
  "exp": 1718661800
}
```

- **만료**: 픽업 시간 기준 `[pickup_time - 20분, pickup_time + 30분]` 윈도우(설정값). 작업지 출근용 `siteToken`은 `aud:"attendance"`, `job` 클레임 포함·근무 시간대 한정.
- **검증 순서**: 서명 → `aud` → `exp/iat` → `app/mp/sub` 일치 → `jti` 미사용(중복 탑승 차단, `uq_boarding_jti`). 통과 시 `method`별 기본 confidence(qr=0.95, nfc=0.95, gps=0.7, ble=0.6) 부여.
- **저장 원칙**: 토큰 원본은 저장하지 않고 `jti`만 보관(TRD §9 최소 저장).

##### 6.2 지오펜스 판정 (PostGIS ST_DWithin)

작업지 좌표는 `Job.site` 참조. 반경(기본 80m, 설정값)으로 진입 판정.

```sql
-- $1: 단말 위경도(lng, lat), $2: applicationId, $3: 반경(m)
SELECT ST_DWithin(
         j.site::geography,
         ST_SetSRID(ST_MakePoint($1_lng, $1_lat), 4326)::geography,
         $3
       ) AS inside,
       ST_Distance(
         j.site::geography,
         ST_SetSRID(ST_MakePoint($1_lng, $1_lat), 4326)::geography
       ) AS distance_m
FROM application a
JOIN job j ON j.id = a.job_id
WHERE a.id = $2;
```

- `inside=true` → `geofence_signal = 1.0`. 경계 근처(반경~반경+오차버퍼, 기본 +40m)는 부분 점수(예 0.5)로 완충해 GPS 오차에 강건하게 한다.
- 탑승 차량 GPS가 작업지 지오펜스 진입 시 `MobilityPlan.status=arrived`, `arrived_at` 기록.

##### 6.3 출근 검증 점수 계산 (TRD §8.4)

```typescript
export function computeVerification(
  signals: VerificationSignals,
  cfg: VerificationConfig,
): VerificationResult {
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const s = {
    qrNfc: clamp(signals.qrNfc),
    geofence: clamp(signals.geofence),
    timeWindow: clamp(signals.timeWindow),
    employerConfirm: clamp(signals.employerConfirm),
  };
  const score =
    cfg.weights.qrNfc * s.qrNfc +
    cfg.weights.geofence * s.geofence +
    cfg.weights.timeWindow * s.timeWindow +
    cfg.weights.employerConfirm * s.employerConfirm;

  const rounded = Math.round(score * 1000) / 1000; // NUMERIC(4,3)
  let status: VerificationResult['status'];
  if (rounded >= cfg.verifiedThreshold) status = 'verified';
  else if (rounded >= cfg.pendingThreshold) status = 'pending_auto_retry';
  else status = 'rejected_or_no_show';
  return { score: rounded, status };
}

// 기본 설정 (PoC로 재조정 가능)
export const DEFAULT_VERIFICATION_CONFIG: VerificationConfig = {
  weights: { qrNfc: 0.35, geofence: 0.25, timeWindow: 0.20, employerConfirm: 0.20 },
  verifiedThreshold: 0.75,
  pendingThreshold: 0.45,
  ruleVersion: 'attn-v1',
};
```

**신호 산출 규칙**:
- `qrNfc`: `check_in`/`check_out` 중 method가 qr/nfc인 이벤트의 최고 confidence(없으면 0).
- `geofence`: 도착/출근 시점 `ST_DWithin` 결과(내부 1.0, 경계 0.5, 외부 0).
- `timeWindow`: `event_time`이 `Job.start_time/end_time` 허용 윈도우 내면 1.0, 경계 ±N분이면 선형 감쇠.
- `employerConfirm`: `completion-confirm`(confirmed=true) 존재 시 1.0, 없으면 0.

##### 6.4 검증 트리거·후속 발행

```typescript
async finalizeIfReady(applicationId: string): Promise<void> {
  const signals = await this.attendance.collectSignals(applicationId);
  const result = computeVerification(signals, this.cfg);
  const proof = await this.proofRepo.upsert(applicationId, signals, result);
  await this.audit.record('work_completion_judged', 'work_completion_proof', proof.id);

  if (result.status === 'verified') {
    await this.trust.onWorkCompleted(proof.seniorId, applicationId, result.score);
    await this.payout.triggerForCompletion(applicationId, proof.id); // 멱등키는 Payout(M6) 책임
    await this.notify.send(proof.seniorId, 'work_completed', { applicationId });
  } else if (result.status === 'pending_auto_retry') {
    await this.retryQueue.add('reverify', { applicationId }, { delay: 5 * 60_000, jobId: applicationId });
  } else {
    await this.risk.publish(applicationId, 'attendance', 'rejected_or_no_show'); // RiskSignal Port
  }
}
```

##### 6.5 미탑승·지연 위험 → 대체 후보 탐색 트리거

```typescript
// 스케줄러: pickup_time + boardingGraceMin(기본 10분) 경과까지 boarding 미발생
async onBoardingTimeout(plan: MobilityPlan): Promise<void> {
  if (plan.status !== 'planned') return;        // 이미 탑승/도착이면 무시
  await this.planRepo.setStatus(plan.id, 'failed');
  await this.risk.publish(plan.applicationId, 'mobility', 'no_boarding'); // RiskSignal Port
  await this.matchFallback.searchAlternates(plan.applicationId, 'no_boarding'); // Match Port(스텁)
  await this.notify.send(plan.seniorId, 'no_boarding_warning', { applicationId: plan.applicationId });
}
```

- 통근 성공 확률(TRD §8.3 `mobility_success_score`)은 본 마일스톤에서 **거리+버퍼 단순 모델**(M4와 동일 입력)로 계획 신뢰도 표시에만 사용하고, 정교화는 M7로 미룬다.

##### 6.6 NFC/BLE 격리

`boarding_method`/`attendance_method` enum에는 nfc/ble를 미리 포함하되, 컨트롤러는 설정 플래그(`ENABLE_NFC_BLE=false`)일 때 해당 method 입력에 `422`를 반환한다. 토큰/신호 산출 코드는 method-agnostic하게 작성해 PoC 통과 후 플래그만 켜면 활성화되도록 한다.

---

#### 7. 클라이언트 화면·컴포넌트

##### 7.1 시니어 앱 (Kotlin + Compose, 접근성 필수)

| 화면 | 구성 | 접근성 |
|---|---|---|
| 픽업 안내 카드 | 픽업 장소(지도 핀+주소), 시간(대형 숫자), 차량/순번, "곧 출발" 카운트다운 | TTS 자동 안내, 200% 글꼴, 고대비 |
| 탑승 QR | `boardingToken` QR 대형 표시, 화면 밝기 자동 최대, 만료 카운트다운 | TalkBack: "기사님께 화면을 보여주세요" 음성, 햅틱 |
| 오늘 갈 일 | 작업 종류·시간·준비물 체크리스트(`prepNotes`) | 큰 체크박스, 음성 읽기 |
| 귀가 안내 | `returnGuide`, 귀가 차량/시간, 도착 알림 | TTS, 가족 알림 연동(선택) |
| 출근 상태 | 출근/퇴근 확인 상태, 검증 진행 표시(대기/완료) | 색+아이콘+텍스트 동시(색맹 대응) |

- 탑승/출근 QR 스캔 실패 시 큰 버튼 "다시 시도"와 GPS 대체 안내. 모든 상태 전이에 음성+햅틱 피드백.

##### 7.2 구인자 앱

| 화면 | 구성 |
|---|---|
| 근무 완료 전자확인 | 오늘 확정 인원 리스트, 각 시니어별 출근 신호 요약(QR/지오펜스/시간), 대형 "근무 완료 확인" 토글 |
| 확인 결과 | 확인 직후 검증 점수/상태(verified/대기) 피드백, 지급 예정 표시(M6 연동) |

- `completion-confirm` 호출 후 200/409(이미 확인) 모두 동일한 "확인됨" UI로 멱등 표시.

##### 7.3 대시보드(참고, M8 소유)

본 마일스톤은 탑승 확인률·출근 확인률·완료 검증률 **계측 포인트만 심는다**(이벤트 카운터). 화면은 M8에서 구성.

---

#### 8. 외부 의존성 Mock → 실연동 전략

| 의존성 | MVP 시작 | 실연동 전환 조건 |
|---|---|---|
| NFC/BLE 탑승·출근 | QR+GPS만(`ENABLE_NFC_BLE=false`) | 현장 정확도 PoC(이슈 #4) 통과 |
| 차량 GPS 피드 | 단말 GPS / 수동 좌표 입력 Mock | 차량 단말 텔레메트리 연동 시 |
| Payout 트리거 | `PayoutTriggerPort` 스텁(로그) | M6 Payout 구현 후 주입 교체 |
| Trust 갱신 | `TrustUpdatePort` 스텁 | M7 Trust 구현 후 |
| 대체 후보 탐색 | `MatchFallbackPort` 스텁(이벤트만) | M4/M7 Match 재탐색 구현 후 |
| 알림 | `NotificationPort` 콘솔/Mock | Notification 모듈/FCM 연동 후 |

**원칙**: 모든 타 모듈/외부 연동은 Port 인터페이스 + 환경별 구현 주입. 본 모듈의 검증·전이 로직은 Port 교체와 무관하게 유지.

---

#### 9. 상태 머신 (MobilityPlan)

```text
planned ──(boarding-event 검증 성공)──> boarding ──(작업지 지오펜스 진입)──> arrived
   │                                        │
   └──(pickup_time + grace 초과, 미탑승)────┴──> failed  ──> RiskSignal(mobility) + 대체 후보 탐색
```

- `planned → failed`: 탑승 타임아웃.
- `boarding → failed`: 장시간(설정값) 도착 미확인(차량 지연) → 위험 이벤트.
- 전이는 모두 `AuditEvent` 기록. 역전이(arrived→boarding 등)는 금지(가드).

---

#### 10. 테스트 케이스 (TRD §12 통근·출근 매핑)

| # | 영역 | 케이스 | 기대 결과 |
|---|---|---|---|
| T1 | 신호 조합 | qr=1, geofence=1, time=1, confirm=1 | score=1.0 → verified |
| T2 | 신호 조합 | qr=1, geofence=1, time=1, confirm=0 | score=0.80 → verified |
| T3 | 신호 조합 | qr=0, geofence=1, time=1, confirm=1 | score=0.65 → pending_auto_retry |
| T4 | QR 누락 | qr=0, geofence=1(0.5 경계), time=1, confirm=0 | score=0.325 → rejected_or_no_show |
| T5 | 임계 경계 | 합산 정확히 0.75 / 0.45 | 0.75→verified, 0.45→pending(경계 포함 분기 검증) |
| T6 | 지오펜스 오차 | 반경 80m 내부/경계(+40m)/외부 | inside=1.0 / 0.5 / 0 신호 산출 |
| T7 | 지오펜스 오차 | GPS 좌표가 반경+오차버퍼 직전/직후 | 부분점수 완충 적용 확인 |
| T8 | 시간대 | check_in이 윈도우 내/경계 ±N분/완전 이탈 | time_window 1.0 / 감쇠 / 0 |
| T9 | 탑승 토큰 | 만료 토큰 / 서명 위조 / jti 재사용 | 410 / 401 / 409 |
| T10 | 미탑승 | pickup_time+grace 초과, boarding 없음 | plan=failed, RiskSignal(mobility)+대체탐색 호출 |
| T11 | 지연 | boarding 후 도착 장시간 미확인 | failed 전이 + 위험 이벤트 |
| T12 | NFC/BLE 격리 | ENABLE_NFC_BLE=false에서 method=nfc | 422 반환 |
| T13 | 멱등 | completion-confirm 2회 호출 | 1회 기록, 2회차 200(중복 미기록) |
| T14 | 후속 발행 | verified 도달 | Payout/Trust Port 1회 호출, 알림 발송 |
| T15 | RBAC | 구인자가 타 공고 completion-confirm | 403 |
| T16 | 재평가 | pending_auto_retry → 5분 후 신호 보강 재계산 | 점수 상승 시 verified 승격 |

- 단위 테스트 필수: `computeVerification`(T1~T5), 토큰 검증(T9), 지오펜스 신호 산출(T6~T8).

---

#### 11. 완료 기준 (Definition of Done)

- [ ] `MobilityPlan`/`BoardingEvent`/`AttendanceEvent`/`WorkCompletionProof` 테이블·enum·PostGIS 인덱스 마이그레이션 적용
- [ ] 5개 소유 엔드포인트가 인증·RBAC·구조화 로그를 통과(상태코드 §4.6 충족)
- [ ] 탑승 JWS 토큰 발급·검증(서명/만료/jti 중복) 동작, 원본 비저장
- [ ] `ST_DWithin` 지오펜스 판정과 경계 완충 동작
- [ ] `computeVerification` 점수·임계값 분기 단위 테스트 통과(T1~T5, T8)
- [ ] verified 시 Payout/Trust 트리거 Port 호출 + 알림(스텁 로그로 확인)
- [ ] 미탑승/지연 시 RiskSignal + 대체 후보 탐색 Port 호출(스텁)
- [ ] NFC/BLE는 플래그로 격리(off 시 422)되고 코드가 method-agnostic
- [ ] 시니어 앱 픽업/탑승 QR/오늘 갈 일·준비물·귀가 화면, 구인자 완료 전자확인 화면 동작(접근성: TTS·고대비·200% 글꼴)
- [ ] 해당 구간 이벤트가 `AuditEvent`에 기록(탑승·출근/퇴근·완료 판정)
- [ ] 탑승 확인률·출근 확인률·완료 검증률 KPI 계측 포인트 심음
- [ ] 데모 산출물(QR 탑승 → 도착 → 출근 → 구인자 확인 → verified)이 staging에서 동작

### M6 — 자동 지급 (Payout / Welfare-Compliance)

**목표**: 근무 완료 검증 이벤트(`WorkCompletionProof.verified`)가 멱등 지급 요청을 트리거하고, 연도별 룰 테이블에 근거해 세금·지원금·구인자 부담·실지급액을 계산한 뒤 지급 원장에 기록한다. 복지 위험 상태는 "자격 판정이 아닌 위험 안내"로 시니어에게 쉽게 전달한다. 실제 PG/은행 연동은 전자금융 규제 게이트 통과 전까지 Mock으로 유지한다.

**선행 조건(의존성)**: M5(통근·출근 자동 확인 — `WorkCompletionProof` 생성). 횡단으로 M1(인증·RBAC), M0(BullMQ/Redis, 마이그레이션, Audit 골격). Trust/Welfare 일부는 M7에서 심화되나 본 마일스톤에서 `WelfarePort` 인터페이스와 룰 테이블 자체는 소유한다.

**데모 산출물**: 근무 완료 → `GET /v3/payouts/preview`로 세전/세금/지원금/구인자부담/실지급액 확인 → `POST /v3/payouts/auto-request`로 멱등 지급 요청(Mock PG) → 원장 기록 → 시니어 앱 지급 예정/완료·누적 소득 표시, 구인자 앱 부담액 표시 → 동일 멱등키 재요청 시 중복 차단(신규 생성 없음) 확인 → 강제 실패 주입 시 BullMQ 재시도 후 보류 상태 표시.

**FR 커버**: FR-S-08·09, FR-E-07, FR-A-06. (PRD §13 "자동 지급 실패", "복지 안내 오해" 리스크 대응, §12 법·컴플라이언스 1~3·6항.)

---

#### 1. 상세 작업 분해

1. **마이그레이션**: `WelfareRule` → `WageRecord` → `Payout` 순서로 테이블 생성(아래 §2 DDL). `Payout.idempotency_key`에 UNIQUE 제약을 반드시 건다.
2. **룰 시드**: `WelfareRule`에 연도별(`year`)·룰키(`rule_key`)별 임계값·수식 JSON을 시드한다. 일용근로 원천세, 기관 지원 비율, 구인자 부담 산식, 복지 소득 위험 임계값을 분리된 `rule_key`로 등록한다. 코드에는 어떤 세율·금액도 하드코딩하지 않는다.
3. **룰 로더**: `WelfareRuleRepository.resolve(year, rule_key)`가 해당 연도 최신 `rule_version`을 반환. 연도 룰 부재 시 폴백 정책(직전 연도 + `warn` 로그) 정의.
4. **지급 계산기**(`PayoutCalculator`): 룰 JSON을 입력받아 `gross → taxable → tax → support_amount → employer_amount → net`을 순수 함수로 계산. 외부 의존 없음(테스트 용이).
5. **지급 상태 머신**(`PayoutStateMachine`): TRD §8.5 전이만 허용(아래 §6). 불법 전이는 예외.
6. **멱등 처리**: `idempotency_key = application_id + ':' + completion_proof_id`. 요청 시 UNIQUE 충돌이면 기존 `Payout` 반환(신규 생성 금지).
7. **PG 어댑터**(`PayoutGateway` 포트): `MockPayoutGateway` 구현(성공/실패/지연을 시드 가능). 실연동은 인터페이스 뒤에 둔다.
8. **재시도 큐**(BullMQ): `payout-request` 큐 + 지수 백오프, 최대 시도 초과 시 `held`로 전이하고 알림.
9. **복지 위험 포트**(`WelfarePort`): 누적 소득 + 룰 임계값으로 위험 등급(`safe|caution|warn|near_limit`) 산출. "자격 판정 아님" 고지와 적용 `rule_version` 동봉.
10. **엔드포인트 4종** 구현(아래 §3): preview / auto-request / wallet / welfare-state + RBAC 가드.
11. **Audit**: 지급 요청·성공·실패·보류·복지 위험 알림을 `AuditEvent`에 기록(payload_hash).
12. **클라이언트**: 시니어 앱(지급 예정/완료, 누적 소득, 복지 위험 쉬운 설명), 구인자 앱(지급 예정·구인자 부담액).
13. **테스트**: 세금 계산 룰 버전별 고정 테스트, 지급 실패·재시도·멱등성(아래 §9).

---

#### 2. 데이터 스키마 (이 마일스톤 소유 테이블)

> 소유: `WelfareRule`, `WageRecord`, `Payout`. 그 외(`Application`, `WorkCompletionProof`, `User`, `AuditEvent`)는 이름 참조만 한다.

```sql
-- 2.1 WelfareRule: 연도별 복지·세무 룰. 코드 하드코딩 금지의 단일 출처.
CREATE TABLE welfare_rule (
  id            BIGSERIAL    PRIMARY KEY,
  year          SMALLINT     NOT NULL,                 -- 적용 연도(예: 2026)
  rule_key      VARCHAR(64)  NOT NULL,                 -- 예: daily_wage_withholding, support_ratio, employer_share, welfare_income_limit
  threshold_value NUMERIC(18,4),                       -- 단일 임계값(룰에 따라 NULL 가능)
  formula_json  JSONB        NOT NULL,                 -- 계산식/구간/공제 파라미터(아래 예시)
  source_note   TEXT,                                  -- 근거(고시/법령/내부정책)
  rule_version  INTEGER      NOT NULL,                 -- 동일 (year, rule_key) 내 버전
  effective_from DATE        NOT NULL,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT uq_welfare_rule UNIQUE (year, rule_key, rule_version)
);
CREATE INDEX ix_welfare_rule_lookup ON welfare_rule (year, rule_key, rule_version DESC);

-- formula_json 예시 (rule_key = 'daily_wage_withholding', 일용근로 원천세):
-- {
--   "daily_deduction": 150000,          // 일 공제액
--   "income_tax_rate": 0.06,            // 산출세액 세율
--   "tax_credit_rate": 0.55,            // 근로소득세액공제율
--   "local_tax_rate": 0.10,             // 지방소득세(소득세 대비)
--   "min_withhold": 1000                // 소액부징수 기준
-- }

-- 2.2 WageRecord: 근무 1건의 임금 사실 기록(지급의 계산 근거).
CREATE TABLE wage_record (
  id            BIGSERIAL    PRIMARY KEY,
  senior_id     BIGINT       NOT NULL REFERENCES "user"(id),
  job_id        BIGINT       NOT NULL,                 -- Job(M2 소유) 참조
  gross_amount  NUMERIC(18,2) NOT NULL,                -- 세전 일당
  taxable_amount NUMERIC(18,2) NOT NULL,               -- 과세표준(일 공제 반영)
  income_type   VARCHAR(20)  NOT NULL DEFAULT 'daily_wage',
  work_date     DATE         NOT NULL,
  year          SMALLINT     NOT NULL,                 -- 룰 매칭용(work_date 연도)
  rule_version  INTEGER      NOT NULL,                 -- 계산에 사용된 daily_wage_withholding 버전
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX ix_wage_record_senior_year ON wage_record (senior_id, year);
CREATE UNIQUE INDEX uq_wage_record_job_senior ON wage_record (job_id, senior_id);

-- 2.3 Payout: 지급 원장 + 상태 머신 + 멱등키.
CREATE TABLE payout (
  id              BIGSERIAL    PRIMARY KEY,
  application_id  BIGINT       NOT NULL,               -- Application(M4 소유) 참조
  senior_id       BIGINT       NOT NULL REFERENCES "user"(id),
  employer_id     BIGINT       NOT NULL REFERENCES "user"(id),
  wage_record_id  BIGINT       REFERENCES wage_record(id),
  gross           NUMERIC(18,2) NOT NULL,
  tax             NUMERIC(18,2) NOT NULL,
  support_amount  NUMERIC(18,2) NOT NULL DEFAULT 0,    -- 기관 지원금
  employer_amount NUMERIC(18,2) NOT NULL,              -- 구인자 부담액
  net             NUMERIC(18,2) NOT NULL,              -- 시니어 실지급액
  status          VARCHAR(16)  NOT NULL DEFAULT 'pending',
                  -- pending | requested | paid | failed | retrying | held
  idempotency_key VARCHAR(128) NOT NULL,               -- application_id:completion_proof_id
  retry_count     INTEGER      NOT NULL DEFAULT 0,
  fail_reason     TEXT,
  gateway_ref     VARCHAR(128),                        -- PG/은행 거래 참조
  requested_at    TIMESTAMPTZ,
  paid_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT uq_payout_idem UNIQUE (idempotency_key),
  CONSTRAINT ck_payout_status CHECK (status IN
    ('pending','requested','paid','failed','retrying','held'))
);
CREATE INDEX ix_payout_senior_status ON payout (senior_id, status);
CREATE INDEX ix_payout_status_retry ON payout (status, retry_count);
```

---

#### 3. API 명세 (이 마일스톤 소유 엔드포인트)

RBAC 약어: S=Senior, E=Employer, A=AgencyAdmin, Sys=System.

##### 3.1 `GET /v3/payouts/preview` — 지급 미리보기 (역할: S, E, A)

쿼리: `?applicationId={id}` (소유 검증: 본인 신청 또는 본인 공고만).

```json
// 200 OK
{
  "applicationId": 4821,
  "year": 2026,
  "ruleVersions": { "daily_wage_withholding": 3, "support_ratio": 2, "employer_share": 1 },
  "gross": 90000,
  "taxable": 0,
  "tax": 0,
  "supportAmount": 54000,
  "employerAmount": 36000,
  "net": 90000,
  "notice": "이 금액은 예상값입니다. 복지 수급 자격을 판정하지 않습니다."
}
```
상태코드: 200 / 400(완료 증빙 없음) / 403(소유 아님) / 404.

##### 3.2 `POST /v3/payouts/auto-request` — 근무 완료 기반 지급 요청 (역할: Sys, A; 멱등)

```json
// 요청
{ "applicationId": 4821, "completionProofId": 9930 }
```
```json
// 201 Created (신규 생성)
{ "payoutId": 7012, "status": "requested", "idempotencyKey": "4821:9930",
  "net": 90000, "duplicated": false }
// 200 OK (멱등 재요청 — 기존 반환, 신규 생성 없음)
{ "payoutId": 7012, "status": "requested", "idempotencyKey": "4821:9930",
  "net": 90000, "duplicated": true }
```
상태코드: 201 / 200(멱등 히트) / 409(증빙 미검증) / 422(룰 부재) / 403.

##### 3.3 `GET /v3/me/wallet` — 지급 및 누적 소득 (역할: S, 본인만)

```json
// 200 OK
{
  "cumulativeIncome": { "year": 2026, "grossSum": 1260000, "netSum": 1260000 },
  "payouts": [
    { "payoutId": 7012, "workDate": "2026-06-16", "net": 90000,
      "status": "paid", "paidAt": "2026-06-17T03:10:00Z" },
    { "payoutId": 7045, "workDate": "2026-06-18", "net": 88000,
      "status": "requested", "expectedPayDate": "2026-06-19" }
  ]
}
```
상태코드: 200 / 403.

##### 3.4 `GET /v3/compliance/welfare-state` — 복지 위험 상태 (역할: S 본인, A)

```json
// 200 OK
{
  "year": 2026,
  "ruleKey": "welfare_income_limit",
  "ruleVersion": 2,
  "cumulativeIncome": 1260000,
  "threshold": 1500000,
  "level": "caution",        // safe | caution | warn | near_limit
  "easyMessage": "올해 받은 돈이 한도에 가까워지고 있어요. 한 번 더 일하기 전에 확인해 주세요.",
  "disclaimer": "이 안내는 위험 알림이며 복지 수급 자격을 판정하지 않습니다."
}
```
상태코드: 200 / 403.

---

#### 4. 백엔드 모듈/파일 구조 (NestJS)

```text
src/payout/
  payout.module.ts
  payout.controller.ts            // preview, auto-request, wallet
  payout.service.ts               // 멱등 요청·상태 전이 오케스트레이션
  payout-calculator.ts            // 순수 계산 함수(gross→...→net)
  payout-state-machine.ts         // 전이 검증
  payout.queue.ts                 // BullMQ 'payout-request' 등록
  payout.processor.ts             // 큐 워커: PG 호출·재시도·held
  dto/preview-query.dto.ts
  dto/auto-request.dto.ts
  entities/payout.entity.ts
  entities/wage-record.entity.ts
  ports/payout-gateway.port.ts    // PayoutGateway 인터페이스
  adapters/mock-payout.gateway.ts // MockPayoutGateway

src/welfare/
  welfare.module.ts
  welfare.controller.ts           // welfare-state
  welfare.service.ts
  welfare-rule.repository.ts       // resolve(year, rule_key) -> 최신 version
  ports/welfare.port.ts            // WelfarePort 인터페이스
  entities/welfare-rule.entity.ts
```

핵심 인터페이스 시그니처(TypeScript):

```typescript
export interface PayoutGateway {
  send(req: PayoutSendRequest): Promise<PayoutSendResult>;
}
export interface PayoutSendRequest {
  idempotencyKey: string; net: number; payoutAccountRef: string;
}
export interface PayoutSendResult {
  ok: boolean; gatewayRef?: string; failReason?: string; retryable?: boolean;
}

export interface WelfarePort {
  evaluate(seniorId: number, year: number): Promise<WelfareState>;
}
export interface WelfareState {
  ruleKey: string; ruleVersion: number; cumulativeIncome: number;
  threshold: number; level: 'safe' | 'caution' | 'warn' | 'near_limit';
  easyMessage: string; disclaimer: string;
}

export interface PayoutRuleSet {
  dailyWageWithholding: WelfareRuleRow;
  supportRatio: WelfareRuleRow;
  employerShare: WelfareRuleRow;
}
```

---

#### 5. 핵심 로직 — 지급 계산 (연도별 룰 테이블 기반, 하드코딩 금지)

```typescript
// payout-calculator.ts — 순수 함수. 어떤 세율/금액도 인자로만 들어온다.
export interface PayoutBreakdown {
  gross: number; taxable: number; tax: number;
  supportAmount: number; employerAmount: number; net: number;
  ruleVersions: Record<string, number>;
}

export function calculatePayout(grossPerDay: number, rules: PayoutRuleSet): PayoutBreakdown {
  // 1) 일용근로 원천세 (formula_json 파라미터로만 계산)
  const w = rules.dailyWageWithholding.formula_json;
  const taxable = Math.max(0, grossPerDay - w.daily_deduction);
  const incomeTax = taxable * w.income_tax_rate;
  const afterCredit = incomeTax * (1 - w.tax_credit_rate);
  const localTax = afterCredit * w.local_tax_rate;
  let tax = afterCredit + localTax;
  if (tax < w.min_withhold) tax = 0;        // 소액부징수
  tax = round0(tax);

  // 2) 기관 지원금 / 구인자 부담 (지원비율 룰 기반)
  const supportRatio = rules.supportRatio.threshold_value; // 예: 0.6
  const supportAmount = round0(grossPerDay * supportRatio);
  const employerAmount = round0(grossPerDay - supportAmount);

  // 3) 시니어 실지급액
  const net = round0(grossPerDay - tax);

  return {
    gross: grossPerDay, taxable, tax, supportAmount, employerAmount, net,
    ruleVersions: {
      daily_wage_withholding: rules.dailyWageWithholding.rule_version,
      support_ratio: rules.supportRatio.rule_version,
      employer_share: rules.employerShare.rule_version,
    },
  };
}
const round0 = (n: number) => Math.round(n);
```

```typescript
// payout.service.ts — 멱등 지급 요청(외부 의존은 포트로 주입)
async autoRequest(applicationId: number, completionProofId: number) {
  const proof = await this.proofPort.getVerified(applicationId, completionProofId);
  if (!proof) throw new ConflictException('completion proof not verified');

  const key = `${applicationId}:${completionProofId}`;
  const existing = await this.payoutRepo.findByIdemKey(key);
  if (existing) return { payout: existing, duplicated: true }; // 중복 차단

  const year = proof.workDate.getFullYear();
  const rules = await this.welfareRuleRepo.resolveRuleSet(year); // 422 if 부재
  const b = calculatePayout(proof.grossPerDay, rules);

  const wage = await this.wageRepo.upsert({ /* gross, taxable, year, rule_version */ });
  const payout = await this.payoutRepo.create({
    applicationId, seniorId: proof.seniorId, employerId: proof.employerId,
    wageRecordId: wage.id, ...b, status: 'pending', idempotency_key: key,
  }); // UNIQUE 충돌 시 catch → 기존 조회 후 duplicated=true 반환

  this.stateMachine.transition(payout, 'requested');
  await this.payoutRepo.save(payout);
  await this.queue.add('payout-request', { payoutId: payout.id }, {
    jobId: key, attempts: 5, backoff: { type: 'exponential', delay: 2000 },
  });
  await this.audit.log('payout.requested', 'payout', payout.id);
  return { payout, duplicated: false };
}
```

```typescript
// payout.processor.ts — 큐 워커: PG 호출 + 재시도 + 보류 전이
@Process('payout-request')
async handle(job: Job<{ payoutId: number }>) {
  const p = await this.payoutRepo.find(job.data.payoutId);
  const r = await this.gateway.send({
    idempotencyKey: p.idempotency_key, net: p.net,
    payoutAccountRef: await this.accountPort.tokenFor(p.seniorId),
  });
  if (r.ok) {
    this.stateMachine.transition(p, 'paid');
    p.paid_at = new Date(); p.gateway_ref = r.gatewayRef;
    await this.audit.log('payout.paid', 'payout', p.id);
  } else if (r.retryable && job.attemptsMade < job.opts.attempts! - 1) {
    this.stateMachine.transition(p, 'failed');     // failed→retrying은 큐가 재투입
    this.stateMachine.transition(p, 'retrying');
    p.retry_count += 1; p.fail_reason = r.failReason;
    throw new Error(r.failReason);                 // BullMQ 재시도 유발
  } else {
    this.stateMachine.transition(p, 'held');       // 시도 소진 → 보류
    p.fail_reason = r.failReason;
    await this.audit.log('payout.held', 'payout', p.id);
    await this.notify.payoutHeld(p);               // 사용자·기관 알림
  }
  await this.payoutRepo.save(p);
}
```

---

#### 6. 지급 상태 머신 (TRD §8.5)

```text
pending → requested → paid
   │          │
   │          └→ failed → retrying → requested
   └→ held
```

| 현재 상태 | 허용 전이 | 트리거 |
|---|---|---|
| pending | requested, held | 지급 요청 큐 등록 / 즉시 보류 |
| requested | paid, failed | PG 성공 / PG 실패 |
| failed | retrying, held | 재시도 가능 / 시도 소진 |
| retrying | requested | 큐 재투입 |
| paid | (종료) | — |
| held | requested | 운영자 수동 재개 |

```typescript
const ALLOWED: Record<PayoutStatus, PayoutStatus[]> = {
  pending:   ['requested', 'held'],
  requested: ['paid', 'failed'],
  failed:    ['retrying', 'held'],
  retrying:  ['requested'],
  paid:      [],
  held:      ['requested'],
};
transition(p: Payout, next: PayoutStatus) {
  if (!ALLOWED[p.status].includes(next))
    throw new Error(`illegal transition ${p.status}→${next}`);
  p.status = next; p.updated_at = new Date();
}
```

---

#### 7. 외부 의존성 Mock → 실연동 전략

| 의존성 | MVP | 실연동 전환 조건 |
|---|---|---|
| PG/은행(`PayoutGateway`) | `MockPayoutGateway`(성공/실패/지연 시드) | 전자금융 규제 검토(TRD 이슈 #2, 로드맵 Phase 0) 통과 후 |
| 복지 룰(`WelfareRule`) | DB 시드 + `WelfarePort` | 연도별 고시 업데이트 프로세스(이슈 #6) 확립 후 자동 갱신 |
| 지급계좌 토큰 | M1 토큰화 참조 | 변동 없음 |

> **법무 게이트(메모)**: 실제 지급 실연동은 전자금융 규제 검토 전까지 금지. `PAYOUT_GATEWAY=mock` 환경변수로 강제하고, prod 빌드에서 실어댑터 주입을 게이트로 차단한다. 비즈니스 로직(계산·상태머신·멱등)은 어댑터 교체와 무관하게 동일하게 동작해야 한다.

---

#### 8. 클라이언트 화면

**시니어 앱(Kotlin/Compose, 접근성 필수: 200% 글꼴·고대비·TalkBack·TTS·큰 터치)**
- 지갑 화면: "받을 돈 / 받은 돈" 큰 카드. 각 카드에 일자·실지급액(`net`)·상태 배지(예정/완료) 표시. TTS로 "6월 16일, 9만 원, 지급 완료" 읽기.
- 누적 소득: 올해 받은 총액을 큰 숫자로. 막대 그래프는 보조.
- 복지 위험: `level`별 색상(safe 초록 / caution 노랑 / warn 주황 / near_limit 빨강)과 `easyMessage`. 하단에 "자격 판정 아님" 고지와 적용 `ruleVersion` 작게 표시.

**구인자 앱**
- 공고별 지급 요약: 시니어별 지급 예정 금액과 **구인자 부담액(`employerAmount`)**·기관 지원금(`supportAmount`) 분리 표시.
- 상태 배지(요청/완료/보류)와 보류 시 사유 안내.

---

#### 9. 테스트 케이스 (TRD §12 "지급" 영역 매핑)

| 구분 | 케이스 | 기대 |
|---|---|---|
| 세금 계산 | `daily_wage_withholding` 룰 v3로 gross=90,000 계산 | tax/net 고정값 일치(룰 버전별 골든 테스트) |
| 세금 계산 | 소액부징수: 산출세액 < `min_withhold` | tax=0 |
| 세금 계산 | 연도 룰 부재 | 422 또는 폴백 + warn 로그 |
| 지급 실패 | Mock PG `ok=false, retryable=true` | failed→retrying 전이, retry_count 증가 |
| 재시도 | 백오프 5회 소진 | 상태 `held`, 사용자·기관 알림, Audit `payout.held` |
| 멱등성 | 동일 `application_id:completion_proof_id` 2회 요청 | 신규 Payout 미생성, 두 번째 `duplicated=true`, 200 |
| 멱등성 | UNIQUE 충돌 동시 요청 경합 | 단일 레코드만 생성 |
| 상태머신 | `paid→requested` 등 불법 전이 | 예외 |
| 복지 | 누적 소득 임계 근접 | `level=near_limit`, disclaimer 포함 |
| RBAC | Senior가 타인 wallet 조회 | 403 |
| Audit | requested/paid/failed/held | 각 이벤트 payload_hash 기록 |

---

#### 10. 완료 기준 (DoD)

- [ ] `WelfareRule`/`WageRecord`/`Payout` 마이그레이션 적용, `Payout.idempotency_key` UNIQUE 동작
- [ ] 세율·금액·비율이 코드에 하드코딩되지 않고 `WelfareRule.formula_json`/`threshold_value`에서만 온다
- [ ] 일용근로 원천세가 룰 버전별 골든 테스트로 고정되어 있다
- [ ] 지급 상태 머신이 TRD §8.5 전이만 허용하고 불법 전이를 막는다
- [ ] 동일 멱등키 재요청이 신규 지급을 생성하지 않는다(중복 차단)
- [ ] `PayoutGateway`가 인터페이스 뒤에 있고 `MockPayoutGateway`로 동작, BullMQ 재시도/백오프/`held` 동작
- [ ] `WelfarePort`가 위험 등급과 "자격 판정 아님" 고지·`ruleVersion`을 반환한다
- [ ] 4개 엔드포인트가 인증·RBAC·구조화 로그를 통과한다
- [ ] 지급 요청/성공/실패/보류/복지 위험 알림이 `AuditEvent`에 기록된다
- [ ] 시니어 앱(지급 예정/완료·누적 소득·복지 위험), 구인자 앱(부담액) 화면이 staging에서 동작한다
- [ ] "근무 완료 → 지급 요청 생성률 ≥98%" KPI 계측 포인트가 심어졌다
- [ ] 실지급 연동은 전자금융 규제 게이트 통과 전까지 Mock으로 차단된다

### M7 — 신뢰·위험 룰 엔진 (Trust/Risk, 노쇼 예방)

**목표**: 신뢰 점수와 위험 신호가 매칭·노쇼 예방·안전 알림에 실제로 반영된다. M4에서 스텁으로 주입했던 `TrustPort`/`WelfarePort`를 실제 구현으로 교체하고, 근무 완료·노쇼·취소 이벤트를 구독해 신뢰 점수를 갱신하며, 위험 신호의 `auto_action`이 추천 순위·하드필터·알림으로 자동 작동한다.

**선행 조건(의존성)**: M4(Match — `MatchRecommendation`/`Application`, `TrustPort`/`WelfarePort` 스텁), M5(Mobility/Attendance — 탑승·출근·근무완료 이벤트), M6(Payout/Welfare — `WelfareRule`, 복지 위험 상태). Notification(M0 기반 알림 발행), Audit(M0 기반 이벤트 기록)는 횡단으로 사용한다.

**데모 산출물**: (1) 노쇼 1건 발생 → `TrustScore` 자동 하향 → 동일 시니어의 차기 `MatchRecommendation` 순위 하락 데모, (2) 통근 점수 미달 후보가 확정 전 하드필터로 차단되는 데모, (3) 고위험 작업 경고/제한 + 가족 선택 알림(출발·도착·귀가) 발생 데모, (4) `severity=block` 위험 신호가 매칭에서 후보를 제외하는 데모.

**FR 커버**: FR-A-07(부분), FR-A-02·03(Trust/Welfare 실주입), FR-S-09(복지 위험), Epic 5 일부, PRD §11 전체.

---

#### 1. 상세 작업 분해

1. `TrustScore`, `RiskSignal` 테이블 마이그레이션 추가(데이터 모델 구축 순서 8단계). 두 테이블만 이 마일스톤이 소유한다.
2. `TrustModule`(NestJS) 신설: `TrustService`(점수 산출/갱신), `RiskService`(위험 신호 생성/조회), `RiskActionService`(auto_action 집행).
3. 신뢰 점수 산출식(PRD §11.2: 완료횟수·출근확인률·취소패턴·통근성공률·상호평가) 가중 합산 함수 구현.
4. 이벤트 구독: 근무완료(`work.completed`), 노쇼(`attendance.no_show`), 취소(`application.cancelled`), 탑승 결과(`mobility.boarding.result`), 상호평가(`review.submitted`)를 구독해 `TrustScore`를 증분 갱신.
5. 위험 신호 생성 규칙 → `severity`/`auto_action` 매핑 테이블 구현(welfare/mobility/attendance/payout/safety).
6. `TrustPort`/`WelfarePort` 실제 구현으로 교체하고 M4 `MatchModule`에 주입. 하드필터(`block`) + 점수(`trust_score`/`welfare_safety_score`) 반영.
7. 노쇼 예방(PRD §11.1): 확정 전 통근점수 반영(M4 연동), 전날(D-1)·당일(D-0) 알림 스케줄(BullMQ), 미탑승 감지 시 대체 후보 탐색 트리거(M5 연동).
8. 안전(PRD §11.3): 고위험 작업 경고/제한 룰, 가족 선택 알림(출발·도착·귀가) 이벤트 발행.
9. 위험 신호 조회 API 1종 + 사용자 신뢰 상태 조회 내부 핸들러. (대시보드용 `/v3/dashboard/risk-signals`는 M8 소유이므로 read 모델만 제공.)
10. 단위/통합 테스트(점수 경계·차단·알림 발생) 작성, AuditEvent 기록 연결.

---

#### 2. 데이터 스키마 (이 마일스톤 소유 테이블)

> 다른 테이블(`User`, `Application`, `MobilityPlan`, `AttendanceEvent`, `WorkCompletionProof`, `Job`, `WelfareRule`)은 이름으로만 참조하며 재정의하지 않는다.

```sql
-- TrustScore: 사용자(주로 시니어)별 신뢰 점수 단일 행(upsert).
CREATE TABLE trust_score (
  user_id                   UUID PRIMARY KEY
                            REFERENCES "user"(id) ON DELETE CASCADE,
  completed_jobs            INTEGER     NOT NULL DEFAULT 0,   -- 완료 횟수
  no_show_count             INTEGER     NOT NULL DEFAULT 0,   -- 무단 노쇼 누적
  cancellation_count        INTEGER     NOT NULL DEFAULT 0,   -- 취소 누적
  late_cancellation_count   INTEGER     NOT NULL DEFAULT 0,   -- 임박(24h 이내) 취소
  attendance_confidence_avg NUMERIC(4,3) NOT NULL DEFAULT 0,  -- 출근 확인률 0~1
  mobility_success_avg      NUMERIC(4,3) NOT NULL DEFAULT 0,  -- 통근 성공률 0~1
  peer_rating_avg           NUMERIC(3,2),                     -- 상호평가 평균 1~5(NULL=이력 없음)
  peer_rating_count         INTEGER     NOT NULL DEFAULT 0,
  score                     NUMERIC(4,3) NOT NULL DEFAULT 0.5, -- 최종 신뢰 점수 0~1
  restriction_until         TIMESTAMPTZ,                      -- 정책상 일시 제한 만료(NULL=제한 없음)
  rule_version              VARCHAR(32) NOT NULL,             -- 산출식 버전(가중치 추적)
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_trust_score_score ON trust_score(score);
CREATE INDEX idx_trust_score_restriction ON trust_score(restriction_until)
  WHERE restriction_until IS NOT NULL;
```

```sql
CREATE TYPE risk_signal_type     AS ENUM ('welfare','mobility','attendance','payout','safety');
CREATE TYPE risk_signal_severity AS ENUM ('info','warn','block');
CREATE TYPE risk_auto_action     AS ENUM (
  'none',                 -- 정보성, 조치 없음
  'notify_user',          -- 사용자 알림
  'notify_family',        -- 가족 선택 알림(출발/도착/귀가/이상)
  'rank_down',            -- 매칭 점수 가산점 하향
  'require_confirm',      -- 신청/확정 전 추가 확인 요구
  'block_match',          -- 매칭 하드필터에서 후보 제외
  'block_apply',          -- 신청 자체 차단
  'trigger_alt_search',   -- 대체 후보 자동 탐색 트리거(미탑승 등)
  'hold_payout'           -- 지급 보류(M6 연동)
);

-- RiskSignal: 사용자/공고 단위로 발생한 위험 신호 이력(append-only).
CREATE TABLE risk_signal (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  job_id       UUID REFERENCES job(id) ON DELETE SET NULL,         -- 공고 무관 신호는 NULL
  type         risk_signal_type     NOT NULL,
  severity     risk_signal_severity NOT NULL,
  reason       VARCHAR(64)  NOT NULL,    -- 규칙 키(예: 'no_show', 'mobility_score_low')
  detail_json  JSONB,                    -- 산출 근거 스냅샷(점수, 임계값 등)
  auto_action  risk_auto_action NOT NULL DEFAULT 'none',
  rule_version VARCHAR(32)  NOT NULL,
  resolved_at  TIMESTAMPTZ,              -- 신호 해소 시각(NULL=활성)
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_risk_signal_user_active ON risk_signal(user_id, created_at DESC)
  WHERE resolved_at IS NULL;
CREATE INDEX idx_risk_signal_job ON risk_signal(job_id);
CREATE INDEX idx_risk_signal_severity ON risk_signal(severity, type);
```

---

#### 3. API 명세 (이 마일스톤 소유 엔드포인트)

소유 엔드포인트는 사용자 본인 신뢰/위험 상태 조회 1종이다. (대시보드 위험 현황 `/v3/dashboard/risk-signals`는 M8 소유, 매칭/신청 엔드포인트는 M4 소유이므로 본 마일스톤은 그 내부에 룰을 주입할 뿐 재정의하지 않는다.)

| Method | Endpoint | 설명 | RBAC |
|---|---|---|---|
| GET | `/v3/me/trust-state` | 본인 신뢰 점수·활성 위험 신호 요약 조회 | Senior, Employer |

**요청**: 본문 없음. JWT의 `sub`로 대상 사용자 결정.

**응답 200** (`GET /v3/me/trust-state`)

```json
{
  "userId": "u-1001",
  "trust": {
    "score": 0.78,
    "grade": "good",
    "completedJobs": 12,
    "noShowCount": 0,
    "cancellationCount": 1,
    "attendanceConfidenceAvg": 0.94,
    "mobilitySuccessAvg": 0.88,
    "peerRatingAvg": 4.6,
    "restrictionUntil": null,
    "ruleVersion": "trust-2026.1"
  },
  "activeRiskSignals": [
    {
      "id": "rs-7", "type": "welfare", "severity": "warn",
      "reason": "welfare_income_near_threshold",
      "autoAction": "require_confirm", "createdAt": "2026-06-17T09:00:00+09:00"
    }
  ]
}
```

**상태코드**: `200` 정상, `401` 미인증, `403` 타인 자원 접근, `404` 신뢰 점수 미생성(최초 1회 신청 전).

---

#### 4. 백엔드 모듈/파일 구조 (NestJS) 및 핵심 인터페이스

```text
src/trust/
  trust.module.ts
  trust.controller.ts              # GET /v3/me/trust-state
  application/
    trust-scoring.service.ts       # 신뢰 점수 산출식
    trust.service.ts               # TrustScore upsert/조회, 이벤트 핸들러
    risk.service.ts                # RiskSignal 생성/해소/조회
    risk-action.service.ts         # auto_action 집행(알림/대체탐색/지급보류 위임)
    risk-rules.ts                  # 규칙 → severity/auto_action 매핑 테이블
    noshow-prevention.service.ts   # D-1/D-0 알림 스케줄, 미탑승 대체탐색
    safety.service.ts              # 고위험 작업 판정, 가족 알림 발행
  adapters/
    trust.port.impl.ts             # TrustPort 실제 구현(M4 주입)
    welfare.port.impl.ts           # WelfarePort 실제 구현(M4 주입)
  events/
    trust.subscribers.ts           # work.completed/no_show/cancelled/boarding/review 구독
  dto/
    trust-state.response.dto.ts
  entities/
    trust-score.entity.ts
    risk-signal.entity.ts
```

핵심 인터페이스 시그니처(TypeScript). M4가 의존하는 Port는 `match` 모듈 쪽에 선언되고, 본 마일스톤이 구현체를 제공한다.

```typescript
// match 모듈이 소유하는 포트 계약(스텁 → 본 마일스톤이 실구현 주입)
export interface TrustPort {
  /** 0~1 정규화 신뢰 점수. 이력 없으면 중립값(0.5). */
  getTrustScore(userId: string): Promise<number>;
  /** 매칭 하드필터: 정책상 일시 제한(restriction_until) 또는 block 신호 존재 여부 */
  isMatchBlocked(userId: string, jobId: string): Promise<boolean>;
}

export interface WelfarePort {
  /** 0~1 복지·안전 점수(높을수록 안전). Match 점수의 welfare_safety_score 항. */
  getWelfareSafetyScore(userId: string, jobId: string): Promise<number>;
  /** 복지 위험이 차단(block) 상태인지 — 하드필터용 */
  isWelfareBlocked(userId: string): Promise<boolean>;
}

// 본 마일스톤 내부 서비스
export interface TrustScoreInput {
  completedJobs: number;
  attendanceConfidenceAvg: number; // 0~1
  cancellationCount: number;
  lateCancellationCount: number;
  noShowCount: number;
  mobilitySuccessAvg: number;      // 0~1
  peerRatingAvg: number | null;    // 1~5, null이면 중립
  peerRatingCount: number;
}
```

---

#### 5. 핵심 로직/알고리즘

##### 5.1 신뢰 점수 산출식 (PRD §11.2)

다섯 구성요소(완료횟수·출근확인률·취소패턴·통근성공률·상호평가)를 각각 0~1로 정규화한 뒤 가중 합산한다. 가중치는 `rule_version`으로 추적한다.

```typescript
// trust-scoring.service.ts
export const TRUST_RULE_VERSION = 'trust-2026.1';

const W = {
  completion: 0.30,   // 완료 횟수(성실 근무 이력)
  attendance: 0.25,   // 자동 출근 확인률(출근 신뢰도)
  cancel:     0.15,   // 취소 패턴(위험 예측, 감점 성격)
  mobility:   0.20,   // 통근 성공률(픽업·거리 매칭 보정)
  peer:       0.10,   // 상호 평가(작업 적합성 보정)
} as const; // 합계 1.00

/** 완료 횟수 → 0~1 포화 곡선(10건에서 1.0 근접) */
function completionScore(n: number): number {
  return 1 - Math.exp(-n / 5);
}

/** 취소 패턴 → 0~1 신뢰도(취소·임박취소·노쇼가 많을수록 0에 수렴) */
function cancellationScore(cancel: number, lateCancel: number, noShow: number): number {
  const penalty = cancel * 0.05 + lateCancel * 0.15 + noShow * 0.40;
  return clamp01(1 - penalty);
}

/** 상호평가 1~5 → 0~1. 이력 없으면 중립 0.6, 표본 5건 미만은 중립 쪽으로 수축 */
function peerScore(avg: number | null, count: number): number {
  if (avg == null || count === 0) return 0.6;
  const raw = (avg - 1) / 4;                 // 1→0, 5→1
  const shrink = Math.min(count, 5) / 5;     // 표본 보정
  return clamp01(0.6 + (raw - 0.6) * shrink);
}

export function computeTrustScore(i: TrustScoreInput): number {
  const s =
    W.completion * completionScore(i.completedJobs) +
    W.attendance * clamp01(i.attendanceConfidenceAvg) +
    W.cancel     * cancellationScore(i.cancellationCount, i.lateCancellationCount, i.noShowCount) +
    W.mobility   * clamp01(i.mobilitySuccessAvg) +
    W.peer       * peerScore(i.peerRatingAvg, i.peerRatingCount);
  return round3(clamp01(s));
}

function clamp01(x: number): number { return Math.max(0, Math.min(1, x)); }
function round3(x: number): number { return Math.round(x * 1000) / 1000; }
```

점수 등급(매칭/표시용): `score >= 0.8 → good`, `0.5~0.8 → normal`, `0.3~0.5 → watch`, `< 0.3 → restricted`. `watch` 이상은 `require_confirm`, `restricted` 또는 `restriction_until > now()`면 매칭 제한.

##### 5.2 신뢰 점수 갱신 트리거 (이벤트 구독)

```typescript
// trust.subscribers.ts — 도메인 이벤트 → TrustScore 증분 갱신
@OnEvent('work.completed')      // M5 WorkCompletionProof.verified
async onCompleted(e: { userId: string; verificationScore: number }) {
  await this.trust.applyDelta(e.userId, (s) => {
    s.completedJobs += 1;
    s.attendanceConfidenceAvg = ewma(s.attendanceConfidenceAvg, e.verificationScore, 0.2);
  });
}

@OnEvent('attendance.no_show')  // M5 미탑승/미출근 확정
async onNoShow(e: { userId: string; jobId: string }) {
  await this.trust.applyDelta(e.userId, (s) => { s.no_show_count += 1; });
  await this.risk.raise({ userId: e.userId, jobId: e.jobId,
    type: 'attendance', reason: 'no_show' });
}

@OnEvent('application.cancelled') // M4 신청 취소
async onCancelled(e: { userId: string; hoursToStart: number }) {
  await this.trust.applyDelta(e.userId, (s) => {
    s.cancellation_count += 1;
    if (e.hoursToStart < 24) s.late_cancellation_count += 1;
  });
}

@OnEvent('mobility.boarding.result') // M5 탑승 성공/실패
async onBoarding(e: { userId: string; success: boolean }) {
  await this.trust.applyDelta(e.userId, (s) => {
    s.mobility_success_avg = ewma(s.mobility_success_avg, e.success ? 1 : 0, 0.2);
  });
}

@OnEvent('review.submitted')    // 상호평가
async onReview(e: { userId: string; rating: number }) {
  await this.trust.applyDelta(e.userId, (s) => {
    s.peer_rating_avg = movingAvg(s.peer_rating_avg, s.peer_rating_count, e.rating);
    s.peer_rating_count += 1;
  });
}
// applyDelta 내부: 카운터 갱신 → computeTrustScore 재계산 → score/updated_at upsert → AuditEvent 기록
// ewma(prev, x, a) = prev*(1-a) + x*a  (이력 없으면 x로 초기화)
```

##### 5.3 위험 신호 생성 규칙 → severity/auto_action 매핑

```typescript
// risk-rules.ts
type Rule = { type: RiskType; severity: Severity; autoAction: AutoAction };

export const RISK_RULES: Record<string, Rule> = {
  // attendance
  no_show:                  { type: 'attendance', severity: 'block', autoAction: 'rank_down' },
  repeated_no_show:         { type: 'attendance', severity: 'block', autoAction: 'block_match' }, // 노쇼 누적 임계 초과
  late_cancellation:        { type: 'attendance', severity: 'warn',  autoAction: 'rank_down' },
  // mobility (노쇼 예방)
  mobility_score_low:       { type: 'mobility',   severity: 'warn',  autoAction: 'require_confirm' }, // 확정 전 통근점수 미달
  mobility_score_block:     { type: 'mobility',   severity: 'block', autoAction: 'block_match' },
  no_boarding_detected:     { type: 'mobility',   severity: 'warn',  autoAction: 'trigger_alt_search' }, // 미탑승 감지
  // welfare (M6 연동)
  welfare_income_near_threshold: { type: 'welfare', severity: 'warn', autoAction: 'require_confirm' },
  welfare_income_over_threshold: { type: 'welfare', severity: 'block', autoAction: 'block_apply' },
  // safety (PRD §11.3)
  high_risk_work_warn:      { type: 'safety',     severity: 'warn',  autoAction: 'notify_user' },
  high_risk_work_block:     { type: 'safety',     severity: 'block', autoAction: 'block_match' },
  family_departure:         { type: 'safety',     severity: 'info',  autoAction: 'notify_family' },
  family_arrival:           { type: 'safety',     severity: 'info',  autoAction: 'notify_family' },
  family_return_home:       { type: 'safety',     severity: 'info',  autoAction: 'notify_family' },
  safety_incident:          { type: 'safety',     severity: 'block', autoAction: 'notify_family' },
  // payout (M6 연동)
  payout_failed:            { type: 'payout',     severity: 'warn',  autoAction: 'hold_payout' },
};

// risk-action.service.ts — auto_action 집행 디스패치
async execute(signal: RiskSignal): Promise<void> {
  switch (signal.auto_action) {
    case 'notify_user':       return this.notify.toUser(signal.user_id, signal);
    case 'notify_family':     return this.safety.notifyFamily(signal);          // 5.5
    case 'require_confirm':   return; // Match가 조회 시점에 반영(추가 확인 플래그)
    case 'rank_down':         return; // TrustPort.getTrustScore에 자동 반영
    case 'block_match':
    case 'block_apply':       return; // TrustPort.isMatchBlocked / WelfarePort.isWelfareBlocked 반영
    case 'trigger_alt_search':return this.noshow.requestAlternative(signal.job_id, signal.user_id); // M5
    case 'hold_payout':       return this.payout.hold(signal.job_id, signal.user_id); // M6
    default:                  return;
  }
  // 모든 집행은 AuditEvent('risk_action') 기록
}
```

##### 5.4 TrustPort/WelfarePort 실구현 → Match 주입 (M4 스텁 교체)

```typescript
// adapters/trust.port.impl.ts
@Injectable()
export class TrustPortImpl implements TrustPort {
  async getTrustScore(userId: string): Promise<number> {
    const t = await this.repo.findByUser(userId);
    return t?.score ?? 0.5; // 이력 없으면 중립
  }
  async isMatchBlocked(userId: string, jobId: string): Promise<boolean> {
    const t = await this.repo.findByUser(userId);
    if (t?.restriction_until && t.restriction_until > new Date()) return true;
    return this.risk.hasActiveBlock(userId, jobId, ['attendance', 'mobility', 'safety']);
  }
}
// adapters/welfare.port.impl.ts → WelfareRule(M6) + RiskSignal(welfare) 결합
```

M4 `MatchModule`은 점수식 `0.10*trust_score + 0.10*welfare_safety_score`(TRD §8.2)에 위 Port 결과를 그대로 사용하고, 하드 블록 조건(`신뢰 점수 정책상 일시 제한`, `복지 위험이 차단 상태`)에 `isMatchBlocked`/`isWelfareBlocked`를 연결한다. **본 마일스톤은 Match 모듈 코드를 재작성하지 않고 Port 구현 바인딩만 교체**한다.

##### 5.5 노쇼 예방 & 안전

```typescript
// noshow-prevention.service.ts
// 확정 시(application.confirmed) D-1/D-0 알림 큐 등록
async onConfirmed(app: { id; userId; jobId; startAt: Date }) {
  await this.queue.add('reminder', { appId: app.id, kind: 'D-1' },
    { delay: msUntil(addDays(app.startAt, -1, '18:00')) });
  await this.queue.add('reminder', { appId: app.id, kind: 'D-0' },
    { delay: msUntil(subHours(app.startAt, 2)) });
}
// 미탑승 감지(M5 mobility.boarding.timeout) → 위험 신호 + 대체 탐색
async onBoardingTimeout(e: { jobId; userId }) {
  await this.risk.raise({ ...e, type: 'mobility', reason: 'no_boarding_detected' });
  // RISK_RULES → auto_action 'trigger_alt_search' → M5 대체 후보 탐색 호출
}

// safety.service.ts (PRD §11.3)
// 공고 작업강도/자세/짐무게/기상/통근 위험 합산 → 고위험 판정
classifyWorkRisk(job): 'normal' | 'warn' | 'block';
// 가족 선택 알림: 출발/도착/귀가 이벤트를 RiskSignal(safety,info,notify_family)로 발행
notifyFamily(signal): // 시니어 동의된 가족 연락처로 Notification 발행(출발·도착·귀가·이상)
```

---

#### 6. 클라이언트 화면·컴포넌트 (해당 시)

| 클라이언트 | 화면/컴포넌트 | 내용 | 접근성 |
|---|---|---|---|
| 시니어 앱 | 위험/안전 안내 배너 | `require_confirm` 시 신청 전 큰 글씨 경고 + 음성(TTS) 안내, 확인 버튼 | 고대비, 200% 글꼴, TalkBack, 큰 터치 영역 |
| 시니어 앱 | 신뢰 상태 카드(선택) | 완료 횟수·출근률을 격려형 문구로 표시(낙인 금지, PRD §11.2) | TTS 읽기 지원 |
| 시니어 앱 | 가족 알림 설정 | 가족 연락처 동의·선택, 출발/도착/귀가 알림 on/off | 단순 토글, 음성 안내 |
| 구인자 앱 | 고위험 작업 경고 | `safety` block/warn 시 공고 등록·확정 단계에서 경고/제한 표시 | 픽토그램 + 텍스트 병기 |

> 추천 순위 하향(`rank_down`)·매칭 제외(`block_match`)는 시니어에게 신뢰 점수 수치를 직접 노출하지 않고, "더 가까운/안전한 일을 먼저 보여드려요" 식 비낙인 문구로 표현한다(PRD §11.2 "낙인보다 예측·예방").

---

#### 7. 외부 의존성 Mock → 실연동 전략

| 의존성 | MVP 시작 | 실연동 전환 조건 |
|---|---|---|
| 가족 알림 채널 | Notification Mock(로그/콘솔) | FCM/SMS 발송 채널 확정 후 |
| 상호평가 입력 | 더미 평가 시드 | 앱 평가 UI 연동 후 |
| 대체 후보 탐색 | M5 탐색 함수 직접 호출 | M5 대체 탐색 안정화 후 |

본 마일스톤은 신규 외부 SaaS 의존이 없다. 알림은 M0 Notification 모듈, 지급 보류는 M6 Payout 모듈 인터페이스로 위임한다.

---

#### 8. 테스트 케이스 (TRD §12 매핑)

매핑 영역: TRD §12 "매칭"(룰 경계값), "통근"(미탑승), "지급"(보류 연동), "보안"(감사 로그).

| # | 케이스 | 입력 | 기대 결과 |
|---|---|---|---|
| T1 | 점수 경계: 완료 0건 신규 | `completedJobs=0`, 평균 중립 | `score≈0.5`, grade=normal |
| T2 | 점수 경계: 노쇼 1회 영향 | 완료 10, no_show 1 | cancellationScore 하락 → `score` 측정값 하향, grade 강등 검증 |
| T3 | 점수 경계: 출근률 0/1 | attendanceConfidenceAvg 0.0 vs 1.0 | 0.25 가중 차이만큼 score 변동 |
| T4 | 차단: 정책 제한 활성 | `restriction_until > now()` | `isMatchBlocked=true`, 후보에서 제외 |
| T5 | 차단: 반복 노쇼 | `repeated_no_show` 신호 active | `block_match` → MatchRecommendation 미생성 |
| T6 | 차단: 복지 초과 | `welfare_income_over_threshold` | `block_apply` → 신청 403/거부 |
| T7 | require_confirm | mobility_score_low 신호 | 신청 전 추가 확인 플래그 노출, 미확인 시 진행 불가 |
| T8 | rank_down 반영 | trust 0.78 vs 0.30 동일 조건 후보 | 0.10 가중 차이로 추천 순위 역전 검증 |
| T9 | 노쇼 예방 알림 | application.confirmed | D-1/D-0 reminder 잡 2건 큐 등록 |
| T10 | 미탑승 대체 탐색 | mobility.boarding.timeout | `no_boarding_detected` 신호 + 대체 탐색 1회 호출 |
| T11 | 안전 경고/제한 | 고위험 작업(짐무게 high) | safety warn→notify_user / block→block_match |
| T12 | 가족 알림 발생 | 출발·도착·귀가 이벤트 | `notify_family` 3종 알림 발행, 동의 없으면 미발행 |
| T13 | 멱등/감사 | 동일 work.completed 2회 | 중복 완료 카운트 방지, RiskAction마다 AuditEvent 기록 |
| T14 | Port 중립값 | TrustScore 미존재 사용자 | `getTrustScore=0.5`, `isMatchBlocked=false` |

단위 테스트 필수: `computeTrustScore`(T1~T3), `RISK_RULES` 매핑(T11). 통합 테스트: 이벤트 구독 → 점수 갱신 → 매칭 반영(T2·T8), 차단(T4~T6), 알림(T9·T12).

---

#### 9. 완료 기준 (DoD) 체크리스트

- [ ] `TrustScore`, `RiskSignal` 테이블 마이그레이션 적용(인덱스 포함)
- [ ] `computeTrustScore` 가중 합산 함수 + `rule_version` 추적, 단위 테스트 통과
- [ ] 근무완료/노쇼/취소/탑승/상호평가 이벤트 구독으로 `TrustScore` 자동 갱신
- [ ] `RISK_RULES` 매핑(type·severity·auto_action) 및 `RiskActionService` 집행 동작
- [ ] `TrustPort`/`WelfarePort` 실구현이 M4 Match에 주입되어 스텁 교체(점수 + 하드필터 반영)
- [ ] 노쇼 예방: 확정 전 통근점수 반영, D-1/D-0 알림 스케줄, 미탑승 시 대체 탐색 트리거(M5 연동)
- [ ] 안전: 고위험 작업 경고/제한, 가족 선택 알림(출발·도착·귀가) 발행(PRD §11.3)
- [ ] `GET /v3/me/trust-state` 인증·RBAC·구조화 로그 통과
- [ ] 위험 신호 생성·집행·점수 갱신이 `AuditEvent`에 기록(payload_hash)
- [ ] 테스트 케이스 T1~T14 통과, 데모 산출물 staging 동작
- [ ] 신뢰 점수 비낙인 표현 가이드 적용(수치 직접 노출 금지)

### M8 — 기관 관제 대시보드 (B2G/Dashboard)

**목표**: 기관(지자체·농촌인력중개센터·농협·복지기관)이 별도 취합 없이 사업별 자동화 상태·성과·예산·위험을 실시간으로 본다. 화면은 개별 접수·배정 업무 입력 화면이 아니라 **관제·정책 설정·성과 확인 화면**이며, 월간/분기 보고서를 CSV/PDF로 자동 생성한다.

**선행 조건(의존성)**: M2~M7 (집계 대상 데이터가 존재해야 지표가 의미를 가진다)
- `Job`/`B2GProgram`(M2), `MatchRecommendation`/`Application`(M4), `MobilityPlan`/`BoardingEvent`/`AttendanceEvent`/`WorkCompletionProof`(M5), `WageRecord`/`Payout`(M6), `TrustScore`/`RiskSignal`(M7), `AuditEvent`(M0~M9 전 구간) — 모두 **타 마일스톤 소유 테이블**이며 본 마일스톤은 read-only로 참조만 한다.
- 인프라: Redis(M0, 지표 캐시), BullMQ(M0, 배치 스케줄러), Object Storage(M0, 리포트 파일 보관).

**데모 산출물**: 실시간 Overview 화면 + 사업별 Program 화면 + 위험 신호 목록 + 월간 보고서 CSV/PDF 다운로드. 지표 수치가 원천 테이블 직접 집계 결과와 일치함을 검증.

**FR 커버**: FR-G-01~06, Epic 6 (US-6.1·6.2·6.3)

---

#### 1. 상세 작업 분해

1. **소유 테이블 `DashboardMetric` 마이그레이션 생성** — 컬럼·제약·인덱스 포함(아래 §3 DDL). `(agency_id, program_id, metric_key, period_start, period_end)` 유니크 제약으로 멱등 upsert 보장.
2. **집계 파이프라인 모드 결정 및 구현** — 하이브리드(배치 주기 집계 + 이벤트 무효화)로 확정(근거는 §5.1). BullMQ 반복 잡 `dashboard-metric-rollup`을 5분 주기와 일/월 경계에 등록.
3. **지표 산출기(MetricCalculator) 구현** — 핵심 지표 10종의 분자/분모 정의(§5.2)를 SQL 집계로 구현. 각 지표는 `(agency_id, program_id, period)` 단위로 산출.
4. **예산 집행 계산기 구현** — `B2GProgram.support_policy`와 `Payout`의 `support_amount`/`employer_amount` 합산으로 집행률·지원금·구인자 부담 분리 계산(§5.3).
5. **지표 캐싱 레이어 구현** — Redis 캐시(키 규칙·TTL·무효화 §5.4). `DashboardMetric`은 영속 스냅샷, Redis는 실시간 핫 캐시 역할.
6. **소유 엔드포인트 5종 구현** — `overview`/`programs/{id}`/`risk-signals`/`reports/monthly`/`reports/export`. 모두 `agency_admin` 역할 가드 + 기관 스코프(자기 `agency_id` 데이터만).
7. **리포트 생성기 구현** — CSV(`csv-stringify`) + PDF(`@react-pdf/renderer`) 자동 생성, Object Storage 업로드 후 서명 URL 반환(§7).
8. **Next.js 대시보드 화면 6종 구현** — Overview/Program/Map/Risk/Automation/Reports(§8). React Query 기반 데이터 패칭, 5분 폴링.
9. **기관별 정책값·룰 버전 확인 화면(우선순위 S)** — `B2GProgram.support_policy`, 적용 `WelfareRule.version` read-only 표시.
10. **테스트** — 지표 정합성(집계기 vs 원천 직접 쿼리), 보고서 수치 일치, RBAC/기관 스코프 격리, 캐시 무효화(§11).

---

#### 2. 화면·지표 매핑 (TRD §11)

| 화면 | 표시 내용 | 주 소비 엔드포인트 |
|---|---|---|
| Overview | 오늘의 신청·매칭·통근·출근·지급 현황, 핵심 지표 10종 카드 | `GET /v3/dashboard/overview` |
| Program | 사업별 예산·참여자·근무 완료·지급, 집행률·지원금/구인자부담 분리 | `GET /v3/dashboard/programs/{id}` |
| Map | 지역별 공고·참여자·통근 경로(좌표 기반) | `overview` + `programs/{id}`(좌표 포함) |
| Risk | 복지·안전·통근·지급 위험 이벤트 목록·심각도 | `GET /v3/dashboard/risk-signals` |
| Automation | 자동화율·실패율·재시도 현황 | `overview`(automation 블록) |
| Reports | 월간/분기 보고서 자동 생성·다운로드 | `GET /v3/reports/monthly`, `GET /v3/reports/export` |

---

#### 3. 데이터 스키마 (소유 테이블: `DashboardMetric`)

본 마일스톤은 `DashboardMetric`만 소유한다. 그 외 테이블은 이름으로만 참조한다.

```sql
-- DashboardMetric: 기관·사업·기간 단위 지표 스냅샷 (집계 파이프라인이 upsert)
CREATE TABLE dashboard_metric (
    id              BIGSERIAL    PRIMARY KEY,
    agency_id       BIGINT       NOT NULL REFERENCES agency(id),
    program_id      BIGINT       NULL     REFERENCES b2g_program(id),  -- NULL = 기관 전체 합산
    metric_key      VARCHAR(64)  NOT NULL,   -- 예: 'auto_apply_completion_rate' (§5.2 키 목록)
    metric_value    NUMERIC(18,4) NOT NULL,  -- 비율은 0~1, 카운트는 정수값, 금액은 원 단위
    numerator       NUMERIC(18,4) NULL,      -- 정합성 검증·드릴다운용 분자
    denominator     NUMERIC(18,4) NULL,      -- 정합성 검증·드릴다운용 분모
    period_type     VARCHAR(16)  NOT NULL,   -- 'realtime' | 'daily' | 'monthly' | 'quarterly'
    period_start    TIMESTAMPTZ  NOT NULL,
    period_end      TIMESTAMPTZ  NOT NULL,
    rule_version    VARCHAR(32)  NULL,       -- 금액 지표 산출 시 적용된 WelfareRule.version 스냅샷
    generated_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),

    CONSTRAINT uq_dashboard_metric
        UNIQUE (agency_id, program_id, metric_key, period_type, period_start, period_end),
    CONSTRAINT ck_metric_period CHECK (period_end >= period_start)
);

-- 조회 패턴: 기관/사업/기간으로 최신 지표 묶음을 끌어온다
CREATE INDEX idx_dashboard_metric_lookup
    ON dashboard_metric (agency_id, program_id, period_type, period_start DESC);
CREATE INDEX idx_dashboard_metric_key
    ON dashboard_metric (metric_key, period_start DESC);
```

> `program_id IS NULL` 행은 기관 전체 롤업이다. PostgreSQL UNIQUE는 NULL을 중복 허용하므로, 전체 롤업 멱등성은 upsert 시 `program_id` 좌표를 `COALESCE` 기준이 아니라 partial unique index로 보강한다.

```sql
-- 기관 전체(program_id NULL) 롤업의 멱등 upsert 보장용 partial unique index
CREATE UNIQUE INDEX uq_dashboard_metric_agency_rollup
    ON dashboard_metric (agency_id, metric_key, period_type, period_start, period_end)
    WHERE program_id IS NULL;
```

---

#### 4. API 명세 (소유 엔드포인트만)

공통: 모든 엔드포인트는 `Authorization: Bearer <JWT>` 필요, **허용 역할 `agency_admin`** (System은 내부 호출 허용). 기관 스코프 가드로 JWT의 `agency_id`와 다른 기관 데이터 접근은 `403`. 미인증 `401`, 권한 불일치 `403`, 리소스 없음 `404`, 검증 실패 `400`.

##### 4.1 `GET /v3/dashboard/overview`

오늘(또는 `period`) 기준 기관 전체 자동화 현황 + 핵심 지표 10종.

요청 쿼리: `?period=today|day&date=2026-06-17` (기본 `today`)

응답 `200`:
```json
{
  "agencyId": 12,
  "period": { "type": "daily", "start": "2026-06-17T00:00:00+09:00", "end": "2026-06-17T23:59:59+09:00" },
  "today": {
    "applications": 142, "matchesConfirmed": 61, "boardings": 55,
    "checkIns": 53, "completionsVerified": 50, "payoutsPaid": 49
  },
  "metrics": {
    "auto_apply_completion_rate":   { "value": 0.82, "numerator": 142, "denominator": 173 },
    "match_confirmation_rate":      { "value": 0.43, "numerator": 61,  "denominator": 142 },
    "boarding_confirmation_rate":   { "value": 0.90, "numerator": 55,  "denominator": 61 },
    "checkin_confirmation_rate":    { "value": 0.96, "numerator": 53,  "denominator": 55 },
    "completion_verification_rate": { "value": 0.94, "numerator": 50,  "denominator": 53 },
    "payout_success_rate":          { "value": 0.98, "numerator": 49,  "denominator": 50 },
    "no_show_rate":                 { "value": 0.028,"numerator": 4,   "denominator": 142 },
    "budget_execution_rate":        { "value": 0.31, "numerator": 31000000, "denominator": 100000000 },
    "participant_count":            { "value": 118, "numerator": 118, "denominator": null },
    "high_risk_alert_count":        { "value": 3,   "numerator": 3,   "denominator": null }
  },
  "automation": { "automationRate": 0.91, "failureRate": 0.04, "retrying": 2 },
  "generatedAt": "2026-06-17T09:05:00+09:00",
  "cache": { "hit": true, "staleSeconds": 42 }
}
```

##### 4.2 `GET /v3/dashboard/programs/{id}`

사업별 예산·참여자·근무 완료·지급 + 예산 집행 분리.

응답 `200`:
```json
{
  "programId": 7, "programName": "2026 가을 수확 시니어 일자리",
  "budgetCode": "AGRI-2026-FALL", "period": { "start": "2026-09-01", "end": "2026-11-30" },
  "ruleVersion": "welfare-2026.1",
  "participants": { "total": 84, "active": 61 },
  "jobs": { "open": 5, "filled": 12, "done": 40, "cancelled": 1 },
  "completion": { "verified": 320, "rejected": 7 },
  "budget": {
    "total": 100000000,
    "executed": 31000000,
    "executionRate": 0.31,
    "supportAmount": 24800000,
    "employerAmount": 6200000,
    "remaining": 69000000
  },
  "payouts": { "paid": 49, "pending": 3, "failed": 1, "held": 0 },
  "metrics": { "no_show_rate": { "value": 0.03 }, "payout_success_rate": { "value": 0.98 } },
  "mapPoints": [
    { "type": "job", "lat": 36.81, "lng": 127.14, "count": 3 },
    { "type": "pickup", "lat": 36.79, "lng": 127.12, "count": 1 }
  ]
}
```
- `id`가 존재하지 않거나 타 기관 사업이면 `404`/`403`.

##### 4.3 `GET /v3/dashboard/risk-signals`

위험 이벤트 현황(복지·안전·통근·지급·출근).

요청 쿼리: `?severity=warn,block&type=payout,welfare&programId=7&page=1&size=50`

응답 `200`:
```json
{
  "total": 3, "page": 1, "size": 50,
  "summary": { "info": 12, "warn": 5, "block": 3 },
  "items": [
    { "id": 901, "type": "payout", "severity": "block", "reason": "계좌 오류로 지급 보류",
      "autoAction": "held_and_notified", "userId": 5521, "jobId": 3140,
      "programId": 7, "createdAt": "2026-06-17T08:40:00+09:00" }
  ]
}
```

##### 4.4 `GET /v3/reports/monthly`

월간(또는 분기) 보고서 데이터 생성/조회. 비동기 생성이 필요하면 `202` + 작업 ID 반환.

요청 쿼리: `?programId=7&year=2026&month=6&format=json`

응답 `200`(데이터) 또는 `202`(생성 중):
```json
{
  "reportId": "rpt_2026-06_prog7",
  "program": { "id": 7, "name": "2026 가을 수확 시니어 일자리" },
  "period": { "type": "monthly", "year": 2026, "month": 6 },
  "kpis": {
    "participant_count": 118, "completions_verified": 320,
    "no_show_rate": 0.03, "payout_success_rate": 0.98,
    "budget_execution_rate": 0.31
  },
  "budget": { "executed": 31000000, "supportAmount": 24800000, "employerAmount": 6200000 },
  "ruleVersion": "welfare-2026.1",
  "generatedAt": "2026-06-17T09:10:00+09:00"
}
```

##### 4.5 `GET /v3/reports/export`

CSV/PDF 파일 자동 생성·다운로드.

요청 쿼리: `?reportId=rpt_2026-06_prog7&format=csv|pdf` (또는 `programId&year&month&format`)

응답 `200`: `Content-Type: text/csv; charset=utf-8` 또는 `application/pdf`, `Content-Disposition: attachment; filename="..."`. 대용량/비동기는 `202` + 서명 URL:
```json
{ "status": "ready", "format": "pdf",
  "downloadUrl": "https://storage.example.com/reports/rpt_2026-06_prog7.pdf?sig=...",
  "expiresAt": "2026-06-17T10:10:00+09:00" }
```
- `format` 미허용 값 `400`, 미존재 `reportId` `404`.

---

#### 5. 핵심 로직/알고리즘

##### 5.1 집계 파이프라인: 이벤트 기반 vs 배치 결정

**결정: 하이브리드 — 주기 배치 롤업(5분/일/월) + 이벤트 기반 캐시 무효화.**

근거:
- 대시보드는 read-only 관제 화면이며 실시간성 요구는 "초 단위"가 아니라 "분 단위"로 충분하다(TRD §11은 관제·성과 화면으로 규정, KPI도 일/월 단위).
- 순수 이벤트 기반(모든 도메인 이벤트가 발생할 때마다 즉시 재집계)은 10종 지표×기관×사업 조합의 재계산 비용과 결합도를 키운다. 솔로/소규모 운영(IMPL §0)에 부적합.
- 순수 배치(예: 야간 1회)는 "오늘의 현황"을 못 보여준다.
- 따라서 **5분 주기 배치 롤업으로 `DashboardMetric` 스냅샷을 갱신**하고, **지급 실패·고위험 block 같은 즉시성 이벤트는 Redis 캐시를 무효화**해 다음 조회 시 즉시 재산출되게 한다. 이는 TRD §13 "대시보드 지표 캐싱" 운영 원칙과 일치.

```text
[5분 주기 BullMQ repeat job: dashboard-metric-rollup]
  for each agency, program(+전체롤업):
    compute 10 metrics for period(today/daily) via MetricCalculator
    upsert into dashboard_metric (멱등: uq 제약)
    write hot snapshot to Redis (TTL 6m)

[일 경계 / 월 경계 job]
  compute daily / monthly / quarterly periods → upsert

[이벤트 구독 (Payout.failed, RiskSignal.severity=block)]
  invalidate Redis key(agency, program) → 다음 조회 시 즉시 재산출(미스 시 동기 계산)
```

##### 5.2 핵심 지표 10종 산출 정의 (분자/분모)

모든 비율 지표는 `metric_value = numerator / denominator` (분모 0이면 `0` 또는 `null` 처리, value=0). 카운트 지표는 분모 `null`.

| metric_key | 지표 | 분자 (numerator) | 분모 (denominator) |
|---|---|---|---|
| `auto_apply_completion_rate` | 자동 신청 완료율 | 시니어 단독으로 완료된 `Application`(applied 이상, 상담사 개입 없음) 수 | 신청 시도(VoiceIntent 기반 신청 진입) 수 |
| `match_confirmation_rate` | AI 매칭 확정률 | `Application.status=confirmed` 수 | 제시된 `MatchRecommendation` 중 신청(`applied`) 수 |
| `boarding_confirmation_rate` | 탑승 확인률 | `BoardingEvent` 생성된 `MobilityPlan` 수 | 픽업 필요(`MobilityPlan` 생성) 건수 |
| `checkin_confirmation_rate` | 출근 확인률 | `AttendanceEvent.type=check_in` 보유 `Application` 수 | 확정(`confirmed`) `Application` 수 |
| `work_completion_verification_rate` | 근무 완료 검증률 | `WorkCompletionProof.status=verified` 수 | 생성된 `WorkCompletionProof` 수 |
| `payout_success_rate` | 지급 성공률 | `Payout.status=paid` 수 | 지급 요청 생성(`requested` 이상) `Payout` 수 |
| `no_show_rate` | 노쇼율 | `Application.status=no_show` 수 | 확정(`confirmed`) `Application` 수 |
| `budget_execution_rate` | 예산 집행률 | 집행 금액(§5.3 `executed`) | `B2GProgram` 배정 예산(`budget_total`) |
| `participant_count` | 사업별 참여자 수 | 기간 내 1회 이상 확정/완료한 distinct `senior_id` 수 | (null) |
| `high_risk_alert_count` | 고위험 알림 수 | `RiskSignal.severity=block` 미해소 건수 | (null) |

```typescript
// 비율 산출 공통 헬퍼
function ratio(num: number, den: number): { value: number; numerator: number; denominator: number } {
  return { value: den > 0 ? +(num / den).toFixed(4) : 0, numerator: num, denominator: den };
}
```

##### 5.3 예산 집행 + 구인자 부담/지원금 분리 계산

`Payout`은 근무 완료 1건당 `gross / tax / support_amount / employer_amount / net`을 보유한다(M6 소유). 사업별 집행은 해당 사업(`program_id`)에 속한 `Job`의 `Application`에 연결된 `Payout`을 합산한다.

```typescript
interface BudgetExecution {
  total: number;          // B2GProgram 배정 예산
  executed: number;       // support_amount + employer_amount 합
  supportAmount: number;  // 기관 지원금 합 (Σ Payout.support_amount)
  employerAmount: number; // 구인자 부담 합 (Σ Payout.employer_amount)
  remaining: number;      // total - executed (음수 방지: max(0, ...))
  executionRate: number;  // executed / total
}

function computeBudget(programBudget: number, payouts: PayoutRow[]): BudgetExecution {
  const paid = payouts.filter(p => p.status === 'paid'); // 집행은 실제 지급 완료 기준
  const supportAmount = sum(paid, p => p.support_amount);
  const employerAmount = sum(paid, p => p.employer_amount);
  const executed = supportAmount + employerAmount;
  return {
    total: programBudget, executed, supportAmount, employerAmount,
    remaining: Math.max(0, programBudget - executed),
    executionRate: programBudget > 0 ? +(executed / programBudget).toFixed(4) : 0,
  };
}
```
> 예산 집행률(`budget_execution_rate`)의 분자는 `executed`(지원금+구인자부담 실지급 합), 분모는 사업 배정 예산. 지원금/구인자부담 분리는 `support_amount`/`employer_amount` 두 컬럼의 독립 합으로 항상 분리 표시한다.

##### 5.4 지표 캐싱 전략

- **키**: `dash:metric:{agencyId}:{programId|all}:{periodType}:{periodKey}` (예: `dash:metric:12:7:daily:2026-06-17`).
- **TTL**: realtime/daily 6분(배치 5분 주기보다 약간 길게 — 미스 폭주 방지). monthly/quarterly 6시간.
- **무효화**: `Payout.failed`, `Payout.paid`, `RiskSignal.severity=block` 이벤트 수신 시 해당 `(agency, program)` 키 삭제 → 다음 조회 시 동기 재산출 후 재캐시.
- **계층**: Redis(핫) → 미스 시 `DashboardMetric`(영속 스냅샷) → 미스 시 원천 직접 집계(동기) → 두 곳 모두 갱신.

```typescript
async function getMetrics(agencyId: number, programId: number | null, period: Period) {
  const key = cacheKey(agencyId, programId, period);
  const cached = await redis.get(key);
  if (cached) return { ...JSON.parse(cached), cache: { hit: true } };
  const snapshot = await metricRepo.findSnapshot(agencyId, programId, period);   // DashboardMetric
  const data = snapshot ?? await calculator.computeAll(agencyId, programId, period); // fallback 동기 집계
  await redis.set(key, JSON.stringify(data), 'EX', ttlFor(period));
  return { ...data, cache: { hit: false } };
}
```

---

#### 6. 백엔드 모듈/파일 구조 (NestJS)

```text
src/modules/dashboard/
  dashboard.module.ts
  controllers/
    dashboard.controller.ts        // /v3/dashboard/*
    reports.controller.ts          // /v3/reports/*
  services/
    metric-calculator.service.ts   // 10종 지표 산출 (원천 read-only 집계)
    metric-rollup.service.ts       // BullMQ 배치 롤업 → DashboardMetric upsert
    budget.service.ts              // 예산 집행/지원금·구인자부담 분리
    metric-cache.service.ts        // Redis 캐시 get/set/invalidate
    report-builder.service.ts      // 월간/분기 데이터 조립
    report-export.service.ts       // CSV/PDF 생성 + Object Storage 업로드
  dto/
    overview-query.dto.ts
    program-metrics.dto.ts
    risk-signal-query.dto.ts
    monthly-report-query.dto.ts
    export-query.dto.ts
  entities/
    dashboard-metric.entity.ts     // 소유 테이블 매핑
  ports/                           // 타 모듈/외부 의존은 인터페이스(Port)로 주입
    metric-source.port.ts          // 원천 테이블 read 추상화
    object-storage.port.ts         // 리포트 파일 보관
  jobs/
    dashboard-rollup.processor.ts   // BullMQ repeat job
```

핵심 인터페이스 시그니처(TypeScript):
```typescript
// 원천 데이터 read 추상화 — Match/Mobility/Attendance/Payout/Risk 모듈에 직접 결합하지 않는다
export interface MetricSourcePort {
  countApplications(scope: MetricScope, statuses: string[]): Promise<number>;
  countRecommendationsApplied(scope: MetricScope): Promise<number>;
  countBoardings(scope: MetricScope): Promise<{ done: number; required: number }>;
  countCheckIns(scope: MetricScope): Promise<number>;
  countCompletionProofs(scope: MetricScope): Promise<{ verified: number; total: number }>;
  countPayouts(scope: MetricScope): Promise<{ paid: number; requested: number; failed: number; held: number }>;
  sumPayoutAmounts(scope: MetricScope): Promise<{ support: number; employer: number }>;
  countDistinctParticipants(scope: MetricScope): Promise<number>;
  countRiskSignals(scope: MetricScope, severities: string[]): Promise<number>;
  getProgramBudget(programId: number): Promise<{ total: number; ruleVersion: string | null }>;
}

export interface MetricScope { agencyId: number; programId: number | null; period: Period; }
export interface Period { type: 'realtime'|'daily'|'monthly'|'quarterly'; start: Date; end: Date; }

export interface ObjectStoragePort {
  put(path: string, body: Buffer, contentType: string): Promise<void>;
  signedUrl(path: string, ttlSeconds: number): Promise<string>;
}

export interface MetricCalculator {
  computeAll(agencyId: number, programId: number | null, period: Period): Promise<MetricBundle>;
}
export interface ReportExportService {
  toCsv(report: MonthlyReport): Promise<Buffer>;
  toPdf(report: MonthlyReport): Promise<Buffer>;
}
```

---

#### 7. CSV/PDF 리포트 자동 생성 구현

- **CSV**: `csv-stringify` (헤더 행 + 지표/예산 행). UTF-8 BOM 부착(엑셀 한글 깨짐 방지).
- **PDF**: `@react-pdf/renderer`로 보고서 템플릿 컴포넌트(`MonthlyReportPdf`) 렌더 → Buffer. 한글 폰트(예: Noto Sans KR) 임베드.
- **양식 표준화(미해결 이슈 #3)**: B2G 기관별 표준 양식은 미확정이므로 **일반 CSV/PDF 양식으로 우회**한다. 템플릿은 `report_template_id`로 추후 교체 가능하도록 `ReportTemplate` 추상으로 분리(현재는 `DefaultTemplate` 하나).
- 생성 파일은 `ObjectStoragePort.put`로 보관 후 서명 URL 반환. 보고서 생성은 `AuditEvent`에 기록(TRD §9.3 "보고서 생성").

```typescript
async function exportReport(report: MonthlyReport, format: 'csv'|'pdf'): Promise<string> {
  const buf = format === 'csv' ? await exporter.toCsv(report) : await exporter.toPdf(report);
  const path = `reports/${report.reportId}.${format}`;
  await storage.put(path, buf, format === 'csv' ? 'text/csv; charset=utf-8' : 'application/pdf');
  await audit.record({ eventType: 'report_generated', entityType: 'report', entityId: report.reportId });
  return storage.signedUrl(path, 3600);
}
```

---

#### 8. 클라이언트(기관 대시보드) 화면·컴포넌트 상세

Next.js(App Router) + TypeScript. 읽기 중심, React Query(5분 폴링 = 배치 주기와 정합). 라우트 `app/dashboard/*`.

| 화면(라우트) | 주요 컴포넌트 | 데이터 패칭 |
|---|---|---|
| Overview (`/dashboard`) | `MetricCardGrid`(10종 카드), `TodayFlowStrip`(신청→매칭→통근→출근→지급), `AutomationGauge` | `useQuery(['overview', date], fetchOverview)`, `refetchInterval: 300_000` |
| Program (`/dashboard/programs/[id]`) | `BudgetBreakdownChart`(지원금/구인자부담 분리 막대), `ParticipantTable`, `JobStatusPie` | `useQuery(['program', id])` |
| Map (`/dashboard/map`) | `RegionMap`(Naver Map, 공고·픽업·참여자 핀), `RouteOverlay` | `overview` + `programs/{id}` `mapPoints` |
| Risk (`/dashboard/risk`) | `RiskSignalTable`(severity 색상: info/warn/block), `SeverityFilter` | `useQuery(['risk', filters])` |
| Automation (`/dashboard/automation`) | `AutomationRateChart`, `FailureBreakdown`, `RetryQueueWidget` | `overview.automation` |
| Reports (`/dashboard/reports`) | `ReportPeriodPicker`(연/월·분기), `GenerateButton`, `DownloadButtons`(CSV/PDF) | `reports/monthly` → `reports/export` |

- 공통: `agency_admin` 세션 가드(미들웨어). 기관 스코프는 서버가 강제하므로 클라이언트는 표시만.
- 정책값·룰 버전 확인(우선순위 S): Program 화면 하단 `PolicyPanel`에 `support_policy`, 적용 `ruleVersion` read-only 표시.
- 접근성: 관제 화면은 데스크톱 위주이나 WCAG AA 대비, 키보드 탐색, 표 `scope`/`aria-label` 부여. 위험 심각도는 색상+텍스트 라벨 병기(색맹 대응).

---

#### 9. 외부 의존성 Mock → 실연동 전략

| 의존성 | MVP 시작 | 실연동 전환 |
|---|---|---|
| Object Storage(리포트 보관) | 로컬 디스크 어댑터(`LocalObjectStorage`) | 클라우드 오브젝트 스토리지 어댑터 교체 |
| Naver Map(Map 화면) | 좌표 핀 정적 렌더/고정 타일 | 지도 SDK 키 발급 후 실연동 |
| B2G 표준 보고서 양식 | 일반 CSV/PDF 기본 템플릿(이슈 #3 우회) | 기관별 `report_template_id` 템플릿 추가 |

원칙(IMPL §5): 모든 외부 연동은 Port 인터페이스 + 환경별 구현 주입. 집계·리포트 비즈니스 로직은 어댑터 교체에 영향받지 않는다.

---

#### 10. 데이터 흐름 요약

```text
[원천 테이블(read-only)]  Application/MatchRec/Mobility/Boarding/Attendance/Proof/Payout/RiskSignal/B2GProgram
        │ (MetricSourcePort 집계 쿼리)
        ▼
MetricCalculator ──> MetricRollupService ──(upsert)──> dashboard_metric (스냅샷)
        │                                                     │
        ▼                                                     ▼
   MetricCacheService (Redis 핫캐시) <───── 이벤트 무효화(Payout.failed / RiskSignal block)
        │
        ▼
Dashboard/Reports Controller ──> Next.js 6 화면 / CSV·PDF Export ──> AuditEvent(report_generated)
```

---

#### 11. 테스트 케이스 (TRD §12 "대시보드: 실시간 지표, 보고서 수치 정합성" 매핑)

| 영역 | 케이스 | 기대 |
|---|---|---|
| 지표 정합성 | 각 지표를 MetricCalculator로 산출한 값 == 원천 테이블 직접 SQL 집계 값 | 10종 모두 일치 |
| 지표 정합성 | 분모 0(데이터 없음) 시 비율 지표 | `value=0`, 예외 없음 |
| 예산 분리 | `support_amount`+`employer_amount` == `executed`, `executionRate=executed/total` | 일치, remaining≥0 |
| 예산 분리 | 배정 예산 0인 사업 | `executionRate=0`, 분모 0 안전 처리 |
| 보고서 수치 | 월간 리포트 JSON 값 == CSV 셀 값 == PDF 표 값 | 세 출력 동일 |
| 보고서 수치 | 월 경계 데이터(말일 23:59 / 익월 00:00) 분류 | 올바른 기간 귀속 |
| 캐시 | `Payout.failed` 이벤트 후 재조회 | 캐시 무효화→재산출, 최신 지급 성공률 반영 |
| 캐시 | TTL 만료 후 조회 | 스냅샷/원천 폴백으로 재산출 |
| RBAC | senior/employer 토큰으로 호출 | `403` |
| 기관 스코프 | A기관 토큰으로 B기관 program 조회 | `403`/`404`(정보 노출 방지) |
| Export | 미지원 `format=xlsx` | `400` |
| Export | 존재하지 않는 `reportId` | `404` |
| Risk | severity/type/programId 필터 조합 | 필터링 정확, summary 카운트 일치 |
| 멱등 롤업 | 같은 기간 롤업 2회 실행 | `DashboardMetric` 행 중복 없음(uq 제약) |

---

#### 12. 완료 기준 (DoD) 체크리스트

- [ ] `DashboardMetric` 테이블·인덱스·유니크 제약 마이그레이션 적용
- [ ] 집계 파이프라인(5분 배치 + 일/월 경계 + 이벤트 무효화) 동작, 멱등 upsert 검증
- [ ] 핵심 지표 10종이 분자/분모 정의대로 산출되고 원천 직접 집계와 일치(단위 테스트 통과)
- [ ] 예산 집행률 + 지원금/구인자 부담 분리 계산 검증
- [ ] 소유 엔드포인트 5종이 인증·`agency_admin` RBAC·기관 스코프 가드·구조화 로그 통과
- [ ] CSV/PDF 리포트 자동 생성(한글 폰트/BOM) 및 Object Storage(Mock=로컬) 다운로드 동작
- [ ] 보고서 생성이 `AuditEvent`에 기록됨
- [ ] Next.js 6 화면(Overview/Program/Map/Risk/Automation/Reports) 데모, 5분 폴링 동작
- [ ] 정책값·룰 버전 확인 패널(우선순위 S) 표시
- [ ] 지표 캐싱(Redis) TTL·무효화 동작, 외부 의존성 Port 뒤 Mock으로 동작
- [ ] 데모: 실시간 Overview + 월간 보고서 CSV/PDF 다운로드 staging 동작

### M9 — 자동화 예외·관측성 하드닝 (Cross-cutting)

**목표**: 자동화 실패가 조용히 사라지지 않고 이벤트로 잡혀 재시도/보류/알림된다. 전 구간의 비즈니스 사건이 변조 불가능한 감사 이벤트로 남고, 자동화율·지급률·노쇼율이 OpenTelemetry 지표로 관측되며, 운영(리전·환경 분리·백업·마스킹·룰 버전)이 표준화된다.

**선행 조건(의존성)**: 전 마일스톤(M0~M8). 특히

- M0: OpenTelemetry 기본 배선, dev/staging/prod 환경 분리, Redis/BullMQ 인프라.
- M5/M6: BullMQ 재시도 큐, `idempotency_key` 규약(`application_id + completion_proof_id`).
- M6: PG/은행 Mock 어댑터의 실패 시뮬레이션 훅, `WelfareRule` 버전 테이블.
- M8: `DashboardMetric` 집계 파이프라인(자동화율/실패율/재시도 카드가 붙을 자리), Risk·Automation 화면.

**데모 산출물**: 강제 실패 주입(STT/통근/출근검증/지급/복지 5종) 시 (1) 해당 `AutomationFailure`·`AuditEvent`가 기록되고, (2) 큐가 멱등하게 재시도하며, (3) 반복 원인이 집계되어 정책값 조정 후보로 표시되고, (4) 장애 알림이 운영 채널로 발송되며, (5) 대시보드 Automation 화면에 자동화율/지급률/노쇼율과 실패·재시도 수치가 반영되는 흐름을 staging에서 시연한다.

> **이 마일스톤이 소유하는 테이블**: `AuditEvent`. 그 외 테이블(`Payout`, `RiskSignal`, `WelfareRule`, `DashboardMetric` 등)은 이름으로만 참조하고 재정의하지 않는다. 자동화 실패의 영속화는 `AuditEvent`와 운영용 보조 테이블(`AutomationFailure` — 본 마일스톤 부속 운영 테이블)로 처리한다.

---

#### 1. 상세 작업 분해

1. **AuditEvent 스키마·인덱스 확정**: `actor_type(user|system|external_api)`, `event_type`, `entity_type/entity_id`, `payload_hash`, `correlation_id`를 포함한 DDL과 조회 인덱스를 만든다(아래 §3).
2. **감사 이벤트 카탈로그 고정**: TRD §9.3의 10개 사건을 `event_type` enum/상수로 고정하고(아래 §5 표), 각 사건의 `entity_type`·필수 payload 필드를 명세화한다.
3. **일괄 기록 메커니즘 구현**: NestJS 전역 인터셉터 + 도메인 이벤트 구독(EventEmitter2) 두 경로를 결합한다. 동기 요청 경로는 인터셉터로, 비동기/백그라운드(큐 워커, 스케줄러) 경로는 이벤트 구독으로 기록해 "전 구간 누락 없음"을 보장한다.
4. **payload_hash 산출 파이프라인**: 정규화(키 정렬·PII 마스킹) → 직렬화 → `SHA-256` 해시. 원본 payload는 저장하지 않고 해시만 보관(개인정보 최소화 + 변조 검출).
5. **자동화 실패 분류기**: TRD §10.1의 5개 유형(STT/통근/출근검증/지급/복지)을 `AutomationFailureType`으로 분류하고 `AutomationFailure` 레코드로 영속화 + `AuditEvent` 기록.
6. **재시도 정책 엔진**: BullMQ 기반 지수 백오프, 멱등키 가드, 실패 원인별 집계 카운터, "동일 원인 N회 초과 → 정책값 조정 후보 플래그".
7. **장애 알림 디스패처**: 지급 실패·외부 API 실패·알림 실패를 채널(운영 Slack/Webhook + 대시보드 배너 + 이메일)로 라우팅. 알림 채널 자체 실패의 무한루프 방지(알림 실패는 채널 외 경로로 기록).
8. **OpenTelemetry 지표 정의·계측**: 자동화율/지급률/노쇼율 메트릭을 정의하고 카운터/게이지로 노출, 대시보드(Automation 화면)와 연동.
9. **운영 하드닝**: 국내 리전 고정, dev/staging/prod 분리 확인, PostgreSQL PITR 백업·복구 리허설, Redis 큐 모니터링, 로그 PII 마스킹 미들웨어, `WelfareRule` 룰 테이블 버전관리 운영 절차.
10. **강제 실패 주입 테스트 하네스**: 5개 유형 각각의 실패를 환경 플래그/테스트 훅으로 주입하고 예외 이벤트·재시도·집계·알림을 검증.

---

#### 2. 아키텍처 개요

```text
[도메인 모듈들]                         [본 마일스톤 횡단 계층]
 Voice/Match/Mobility/Attendance ──emit──▶ DomainEvent (EventEmitter2)
 Payout/Welfare/Notification               │
                                           ├─▶ AuditInterceptor (동기 요청 경로)
 (HTTP 요청 처리)            ──intercept──▶ │
                                           ▼
                                    AuditService
                                  ├ payload 정규화/마스킹 → SHA-256 → payload_hash
                                  └ INSERT AuditEvent
                                           │
       실패 발생 시 ─────────────────────▶ AutomationFailureService
                                  ├ classify(type) → AutomationFailure 저장 + AuditEvent
                                  ├ enqueue(retryQueue, idempotencyKey)  ──▶ BullMQ
                                  └ aggregate(causeKey) → 반복 시 정책조정 후보 플래그
                                           │
                       지급/외부API/알림 실패 ─▶ AlertDispatcher ─▶ Slack/Webhook/Email/대시보드배너
                                           │
                                   OpenTelemetry Meter
                                  └ automation_rate / payout_success_rate / no_show_rate
                                           ▼
                                    Collector → 대시보드(Automation)
```

---

#### 3. 데이터 스키마 (소유 테이블만)

##### 3.1 `AuditEvent` (소유, DDL)

```sql
CREATE TABLE audit_event (
  id            BIGSERIAL PRIMARY KEY,
  actor_type    VARCHAR(16)  NOT NULL
                CHECK (actor_type IN ('user','system','external_api')),
  actor_id      VARCHAR(64),                       -- user_id / 'system' / 외부연동 식별자(NULL 허용)
  event_type    VARCHAR(48)  NOT NULL,             -- §5 카탈로그 enum 값
  entity_type   VARCHAR(48)  NOT NULL,             -- 'application','payout','risk_signal','welfare_rule' 등
  entity_id     VARCHAR(64)  NOT NULL,
  payload_hash  CHAR(64)     NOT NULL,             -- SHA-256 hex, 원본 비저장
  correlation_id VARCHAR(64),                      -- OTel trace_id 연계, 한 흐름 추적
  rule_version  VARCHAR(32),                       -- 룰 변경/지급 등 룰 의존 사건의 버전 스냅샷
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_entity      ON audit_event (entity_type, entity_id);
CREATE INDEX idx_audit_event_type  ON audit_event (event_type, created_at DESC);
CREATE INDEX idx_audit_actor       ON audit_event (actor_type, actor_id);
CREATE INDEX idx_audit_correlation ON audit_event (correlation_id);
CREATE INDEX idx_audit_created_at  ON audit_event (created_at DESC);

-- 변조 방지: 감사 테이블은 INSERT만 허용(UPDATE/DELETE 차단은 DB 권한 또는 트리거로 강제)
REVOKE UPDATE, DELETE ON audit_event FROM app_runtime_role;
```

##### 3.2 `AutomationFailure` (본 마일스톤 부속 운영 테이블, DDL)

> 자동화 실패의 재시도·집계·정책조정을 위한 운영 상태 테이블. TRD 논리 모델에 명시되지 않은 본 마일스톤 부속 산출물이다.

```sql
CREATE TABLE automation_failure (
  id              BIGSERIAL PRIMARY KEY,
  failure_type    VARCHAR(24) NOT NULL
                  CHECK (failure_type IN ('stt','mobility','attendance','payout','welfare')),
  entity_type     VARCHAR(48) NOT NULL,
  entity_id       VARCHAR(64) NOT NULL,
  cause_key       VARCHAR(64) NOT NULL,            -- 집계 단위: 'payout.pg_timeout' 등 정규화된 원인 키
  detail_hash     CHAR(64),                        -- 상세(마스킹 후) 해시
  idempotency_key VARCHAR(96),                     -- 재시도 멱등 가드
  status          VARCHAR(16) NOT NULL DEFAULT 'open'
                  CHECK (status IN ('open','retrying','resolved','held','escalated')),
  retry_count     INT NOT NULL DEFAULT 0,
  max_retry       INT NOT NULL DEFAULT 5,
  next_retry_at   TIMESTAMPTZ,
  policy_review   BOOLEAN NOT NULL DEFAULT FALSE,  -- 반복 원인 → 정책값 조정 후보
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_af_type_status ON automation_failure (failure_type, status);
CREATE INDEX idx_af_cause       ON automation_failure (cause_key, created_at DESC);
CREATE INDEX idx_af_policy      ON automation_failure (policy_review) WHERE policy_review = TRUE;
CREATE UNIQUE INDEX uq_af_idem  ON automation_failure (idempotency_key) WHERE idempotency_key IS NOT NULL;
```

---

#### 4. API 명세 (소유 엔드포인트만)

운영/관제용 read 중심 엔드포인트. 모두 `AgencyAdmin` 또는 운영자 역할만 허용한다(System은 내부 기록 전용, 외부 노출 없음).

##### 4.1 감사 이벤트 조회

```
GET /v3/audit/events?entityType=payout&entityId=PAY-123&from=2026-06-01&to=2026-06-17&page=1
역할: AgencyAdmin
```

응답 200:

```json
{
  "page": 1,
  "total": 2,
  "items": [
    {
      "id": 91021,
      "actorType": "system",
      "actorId": "system",
      "eventType": "PAYOUT_FAILED",
      "entityType": "payout",
      "entityId": "PAY-123",
      "payloadHash": "9f2c…e7",
      "correlationId": "trace-7a1b…",
      "ruleVersion": "wage-2026.1",
      "createdAt": "2026-06-17T02:11:09Z"
    }
  ]
}
```

##### 4.2 자동화 실패 현황(집계)

```
GET /v3/automation/failures?type=payout&status=open&groupBy=cause
역할: AgencyAdmin
```

응답 200:

```json
{
  "summary": [
    { "causeKey": "payout.pg_timeout", "count": 14, "policyReview": true },
    { "causeKey": "payout.account_invalid", "count": 3, "policyReview": false }
  ],
  "totalOpen": 17
}
```

##### 4.3 실패 건 재시도 트리거(수동 개입)

```
POST /v3/automation/failures/{id}/retry
역할: AgencyAdmin
```

응답 202:

```json
{ "id": 5521, "status": "retrying", "idempotencyKey": "APP-88:PROOF-88", "enqueuedAt": "2026-06-17T02:20:00Z" }
```

오류 코드: `409`(이미 resolved), `423`(held — 법무/지급 게이트로 잠김), `404`(미존재).

##### 4.4 관측 지표 스냅샷

```
GET /v3/observability/metrics?window=24h
역할: AgencyAdmin
```

응답 200:

```json
{
  "window": "24h",
  "automationRate": 0.91,
  "payoutSuccessRate": 0.985,
  "noShowRate": 0.027,
  "retryBacklog": 6
}
```

---

#### 5. 전 구간 감사 이벤트 카탈로그 (TRD §9.3 매핑)

`AuditService`가 일괄 기록하는 사건 목록. 모든 사건은 인터셉터(동기) 또는 도메인 이벤트 구독(비동기)으로 단일 경로(`AuditService.record`)를 거친다.

| event_type | 트리거 사건 | actor_type | entity_type | 발생 마일스톤 |
|---|---|---|---|---|
| `APPLICATION_CREATED` | 신청 | user | application | M4 |
| `MATCH_RECOMMENDED` | 매칭 후보 제시 | system | match_recommendation | M4 |
| `APPLICATION_CONFIRMED` | 확정 | system | application | M4 |
| `BOARDING_RECORDED` | 탑승 | user/system | boarding_event | M5 |
| `ATTENDANCE_RECORDED` | 출근/퇴근 | user/system | attendance_event | M5 |
| `WORK_COMPLETION_VERIFIED` | 근무 완료 판정 | system | work_completion_proof | M5 |
| `PAYOUT_REQUESTED` | 지급 요청 | system | payout | M6 |
| `PAYOUT_SUCCEEDED` | 지급 성공 | external_api | payout | M6 |
| `PAYOUT_FAILED` | 지급 실패 | external_api | payout | M6 |
| `WELFARE_RISK_ALERTED` | 복지 위험 알림 | system | risk_signal | M6/M7 |
| `RULE_CHANGED` | 정책 룰 변경 | user | welfare_rule | M6/M9 |
| `REPORT_GENERATED` | 보고서 생성 | user/system | report | M8 |

---

#### 6. 백엔드 모듈/파일 구조 및 핵심 인터페이스

```text
src/audit/
  audit.module.ts
  audit.interceptor.ts          # 전역 인터셉터(동기 요청 경로)
  audit.listener.ts             # EventEmitter2 도메인 이벤트 구독(비동기 경로)
  audit.service.ts              # record(): 정규화→마스킹→해시→INSERT
  audit.controller.ts           # GET /v3/audit/events
  entities/audit-event.entity.ts
  audit-event-type.enum.ts      # §5 카탈로그
  hash/payload-hasher.ts        # 정규화+SHA-256
src/automation/
  automation.module.ts
  automation-failure.service.ts # 분류·영속화·집계·정책조정 플래그
  retry-policy.service.ts       # BullMQ 큐 정의/백오프/멱등 가드
  alert-dispatcher.service.ts   # 장애 알림 라우팅
  automation.controller.ts      # /v3/automation/failures*
  entities/automation-failure.entity.ts
src/observability/
  metrics.service.ts            # OTel Meter, 3대 지표
  observability.controller.ts   # GET /v3/observability/metrics
  ports/                        # 외부 채널 Port(주입)
    alert-channel.port.ts
    metrics-exporter.port.ts
src/common/logging/
  pii-mask.middleware.ts        # 로그 PII 마스킹
```

핵심 인터페이스(TypeScript):

```ts
// 감사 기록 단일 진입점
export interface AuditRecordInput {
  actorType: 'user' | 'system' | 'external_api';
  actorId?: string;
  eventType: AuditEventType;          // §5 enum
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;   // 저장 전 마스킹+해시, 원본 비저장
  correlationId?: string;
  ruleVersion?: string;
}
export interface AuditService {
  record(input: AuditRecordInput): Promise<void>;
}

// payload_hash 산출
export interface PayloadHasher {
  hash(payload: Record<string, unknown>): string; // 정규화→마스킹→SHA-256(hex)
}

// 자동화 실패 분류·처리
export type AutomationFailureType = 'stt' | 'mobility' | 'attendance' | 'payout' | 'welfare';
export interface AutomationFailureInput {
  type: AutomationFailureType;
  entityType: string;
  entityId: string;
  causeKey: string;                   // 정규화된 원인 키 (집계 단위)
  detail?: Record<string, unknown>;
  idempotencyKey?: string;
  retryable: boolean;
}
export interface AutomationFailureService {
  capture(input: AutomationFailureInput): Promise<void>;
}

// 재시도 정책(Port: 큐는 BullMQ 구현 주입)
export interface RetryPolicyPort {
  enqueue(jobName: string, payload: unknown, idempotencyKey: string): Promise<void>;
  backoff(attempt: number): number;   // 지수 백오프(ms)
}

// 장애 알림 채널(Port: Slack/Webhook/Email/대시보드 구현 주입)
export interface AlertChannelPort {
  send(alert: { severity: 'warn' | 'critical'; title: string; body: string; dedupeKey: string }): Promise<void>;
}

// 관측 지표(Port: OTel Exporter 주입)
export interface MetricsService {
  recordAutomationOutcome(stage: string, success: boolean): void; // 자동화율
  recordPayoutOutcome(success: boolean): void;                    // 지급률
  recordNoShow(applicationId: string): void;                      // 노쇼율
}
```

---

#### 7. 핵심 로직/알고리즘

##### 7.1 payload_hash 산출

```ts
hash(payload: Record<string, unknown>): string {
  const masked = maskPII(payload);            // phone, account, lat/lng 등 마스킹
  const normalized = stableStringify(masked); // 키 정렬로 직렬화 결정성 확보
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}
// maskPII: 전화번호 → 010****1234, 계좌토큰/좌표/이름은 ***로 치환 후 해시
```

##### 7.2 일괄 감사 기록(인터셉터 + 이벤트 구독 이중화)

```ts
// 동기 요청: 응답 성공 시 매핑된 event_type 자동 기록
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const meta = this.reflector.get(AUDIT_META, ctx.getHandler()); // @Audit(eventType, entityType)
    return next.handle().pipe(tap(async (res) => {
      if (!meta) return;
      await this.audit.record({
        actorType: ctx.actorType(), actorId: ctx.actorId(),
        eventType: meta.eventType, entityType: meta.entityType,
        entityId: meta.resolveId(res), payload: res,
        correlationId: ctx.traceId(), ruleVersion: meta.ruleVersion?.(res),
      });
    }));
  }
}
// 비동기/큐 워커: 도메인 이벤트 발행 → 리스너가 동일 AuditService.record 호출
@OnEvent('payout.failed')
async onPayoutFailed(e: PayoutFailedEvent) {
  await this.audit.record({ actorType: 'external_api', eventType: 'PAYOUT_FAILED',
    entityType: 'payout', entityId: e.payoutId, payload: e, correlationId: e.traceId });
}
```

##### 7.3 자동화 실패 분류 + 재시도 + 정책조정 플래그

```ts
async capture(input: AutomationFailureInput): Promise<void> {
  // 1) 영속화 + 감사 기록
  const failure = await this.repo.upsertByIdempotency(input);
  await this.audit.record({
    actorType: 'system', eventType: this.toAuditType(input.type),
    entityType: input.entityType, entityId: input.entityId,
    payload: { causeKey: input.causeKey }, // detail은 해시만
  });

  // 2) 멱등 재시도 큐 적재(재시도 가능 + 한도 미만)
  if (input.retryable && failure.retryCount < failure.maxRetry) {
    await this.retry.enqueue(`retry:${input.type}`, input,
      input.idempotencyKey ?? `${input.entityType}:${input.entityId}`);
    await this.repo.markRetrying(failure.id, this.retry.backoff(failure.retryCount + 1));
  } else if (failure.retryCount >= failure.maxRetry) {
    await this.repo.escalate(failure.id);                 // 한도 초과 → escalated
    await this.alerts.dispatchEscalation(failure);
  }

  // 3) 원인 집계 → 반복 시 정책값 조정 후보
  const count = await this.repo.countByCause(input.causeKey, '24h');
  if (count >= POLICY_REVIEW_THRESHOLD) {
    await this.repo.flagPolicyReview(input.causeKey);     // 대시보드에 '정책값 조정 후보' 표시
  }

  // 4) 지급/외부API/알림 실패는 장애 알림
  if (this.isAlertable(input.type, input.causeKey)) {
    await this.alerts.dispatch(failure);
  }
}
```

##### 7.4 재시도 정책 (BullMQ)

- 큐: `retry:stt`, `retry:mobility`, `retry:attendance`, `retry:payout`, `retry:welfare`.
- 백오프: 지수(`min(2^attempt * 1000, 5min)`) + jitter. 최대 `max_retry`(기본 5).
- 멱등 가드: 지급은 `idempotency_key = application_id + completion_proof_id`(M6 규약 재사용). 큐 jobId에 멱등키를 사용해 중복 적재 차단.
- 한도 초과: `escalated` 상태 + `critical` 알림. 지급 실패 중 계좌오류 등 비재시도성 원인은 즉시 `held`.

##### 7.5 장애 알림 라우팅

| 실패 | 채널 | severity | dedupe |
|---|---|---|---|
| 지급 실패 | 운영 Slack/Webhook + 대시보드 배너 | critical | `payout:{causeKey}:{hour}` |
| 외부 API 실패 | Slack/Webhook | warn(반복 시 critical) | `extapi:{provider}:{hour}` |
| 알림(FCM 등) 실패 | 대시보드 배너 + 로그(채널 자체 회피) | warn | `notify:{hour}` |

> 알림 채널 자체 실패는 같은 알림 채널로 재전송하지 않는다(무한루프 방지). 대시보드 배너/구조화 로그로만 남긴다.

---

#### 8. OpenTelemetry 지표 정의

| 지표 | 종류 | 산식 | 라벨 |
|---|---|---|---|
| `automation_rate` | gauge(파생) | 자동 처리 성공 단계 수 / 전체 단계 시도 수 | `stage`(match/mobility/attendance/payout) |
| `payout_success_rate` | gauge(파생) | `paid` / (`paid`+`failed`) | `provider` |
| `no_show_rate` | gauge(파생) | `no_show` / 확정 신청 수 | `program_id` |
| `automation_failures_total` | counter | 누적 실패 수 | `type`, `cause_key` |
| `retry_backlog` | gauge | 미해결 재시도 큐 길이 | `queue` |

- 카운터(`recordAutomationOutcome`/`recordPayoutOutcome`/`recordNoShow`)로 원천 수집 → Collector에서 비율(rate) 파생.
- `correlation_id = trace_id`로 `AuditEvent`와 트레이스를 연결해 실패 한 건을 끝까지 추적.
- 대시보드 연동: M8 `DashboardMetric` 집계와 Automation 화면 카드(자동화율/지급률/노쇼율 + 실패·재시도·정책조정 후보)에 바인딩.

---

#### 9. 대시보드(기관 관제) 연동 상세

- **Automation 화면**(M8): 자동화율/지급률/노쇼율 추세, 실패 유형별 카운트, 재시도 backlog, `policy_review=true`인 `cause_key` 목록("정책값 조정 후보" 배지).
- **Risk 화면**: 지급 실패·외부 API 실패·알림 실패 배너(critical 우선).
- **접근성**: 운영자 화면이므로 대비/포커스 표시 준수. 배너는 색상만이 아니라 텍스트 라벨(critical/warn)로 의미 전달.

---

#### 10. 운영 하드닝 체크 (TRD §13)

| 항목 | 구현/운영 조치 |
|---|---|
| 국내 리전 | 클라우드 리전 국내 고정, 데이터·백업 모두 국내 |
| 환경 분리 | dev/staging/prod 별 DB·Redis·시크릿 완전 분리(M0 연계 확인) |
| PostgreSQL PITR | WAL 아카이빙 + 자동 스냅샷, 분기 1회 복구 리허설 |
| Redis 큐 모니터링 | 큐 길이·실패율·DLQ 알람, `retry_backlog` 지표 노출 |
| 로그 PII 마스킹 | `pii-mask.middleware`로 전화/계좌/좌표/이름 마스킹 후 출력 |
| 룰 테이블 버전관리 | `WelfareRule.version` 변경 시 `RULE_CHANGED` 감사 기록 + 이전 버전 불변 보관 |

---

#### 11. 외부 의존성 Mock → 실연동 전략

| 의존성 | MVP 시작 | 실연동 전환 |
|---|---|---|
| 알림 채널(Slack/Webhook/Email) | Webhook Mock(콘솔/스텁) | 운영 채널 URL 주입(`AlertChannelPort` 교체) |
| OTel Exporter | Console/OTLP local | 관측 백엔드(예: Grafana/Tempo) OTLP 엔드포인트 |
| PG 실패 시뮬레이션 | Mock 어댑터의 강제 실패 훅(M6) | 실 PG 오류코드 매핑으로 `cause_key` 정규화 |

원칙: 채널·익스포터는 Port 인터페이스 뒤에서 환경별 주입. 비즈니스 로직(분류·집계·정책 플래그)은 불변.

---

#### 12. 테스트 케이스 (TRD §12 — 보안/지급 영역 매핑)

| # | 케이스 | 기대 |
|---|---|---|
| T-1 | STT 실패 주입 | `automation_failure(type=stt)` + `AuditEvent` 기록, 큰 선택지 재확인 흐름 트리거 |
| T-2 | 통근 미탑승 주입 | `type=mobility` 실패 기록, 대체 후보 탐색 트리거, 위험 이벤트 연계 |
| T-3 | 출근검증 점수 0.45~0.74 | `type=attendance` 실패 + `pending_auto_retry` 재시도 적재 |
| T-4 | 지급 PG timeout 주입 | `PAYOUT_FAILED` 감사 + 멱등 재시도, 동일 `idempotency_key` 중복 적재 차단 |
| T-5 | 지급 계좌오류(비재시도) | 즉시 `held` + critical 알림, 재시도 없음 |
| T-6 | 동일 `cause_key` 임계 초과 | `policy_review=true` 플래그, 대시보드 '정책값 조정 후보' 노출 |
| T-7 | 복지 기준 접근 주입 | `type=welfare` + `WELFARE_RISK_ALERTED` 감사, 신청 전 경고/확인 |
| T-8 | payload_hash 결정성 | 동일 payload(키 순서 무관) → 동일 해시, 1바이트 변경 시 해시 변동 |
| T-9 | 감사 변조 차단 | `audit_event` UPDATE/DELETE 시도 권한 거부 |
| T-10 | PII 마스킹 | 로그·해시 입력에서 전화/계좌/좌표/이름이 원문 노출 안 됨 |
| T-11 | 알림 채널 실패 | 동일 채널 재전송 안 함, 대시보드/로그로만 기록(무한루프 없음) |
| T-12 | OTel 지표 | 강제 실패/성공 시 `automation_rate`/`payout_success_rate`/`no_show_rate` 값 갱신 |
| T-13 | RBAC | `/v3/audit/*`, `/v3/automation/*`를 senior/employer가 호출 시 403 |

---

#### 13. 완료 기준 (DoD) 체크리스트

- [ ] `AuditEvent` DDL·인덱스 적용, UPDATE/DELETE 권한 차단 확인
- [ ] §5 카탈로그 12개 사건이 인터셉터/이벤트 구독 단일 경로로 전부 기록됨(누락 0)
- [ ] `payload_hash`가 정규화+마스킹+SHA-256으로 산출되고 원본 payload 비저장
- [ ] 5개 실패 유형(STT/통근/출근검증/지급/복지) 분류·영속화·감사 기록
- [ ] BullMQ 재시도(지수 백오프·멱등키), 한도 초과 escalated, 비재시도성 즉시 held
- [ ] 동일 원인 임계 초과 시 `policy_review` 플래그 → 대시보드 표시
- [ ] 장애 알림(지급/외부API/알림 실패) 채널 라우팅 + 알림 무한루프 방지
- [ ] OTel 자동화율/지급률/노쇼율 + 실패/재시도 지표 정의·계측·대시보드 연동
- [ ] 운영 하드닝(국내 리전/환경 분리/PITR 리허설/Redis 모니터링/로그 마스킹/룰 버전관리) 완료
- [ ] 강제 실패 주입 하네스로 T-1~T-13 통과, staging 데모 동작
- [ ] `RULE_CHANGED` 감사 기록과 룰 이전 버전 불변 보관 확인

## 4. 데이터 모델 구축 순서 (마이그레이션)

TRD §6 논리 모델을 의존성 순으로 마이그레이션한다.

1. `User` → `SeniorProfile`, `EmployerProfile`, `Agency`, `B2GProgram`
2. `Job`
3. `VoiceIntent`
4. `MatchRecommendation` → `Application`
5. `MobilityPlan` → `BoardingEvent`
6. `AttendanceEvent` → `WorkCompletionProof`
7. `WageRecord`, `WelfareRule` → `Payout`
8. `TrustScore`, `RiskSignal`
9. `AuditEvent`, `DashboardMetric`

> PostGIS 좌표 컬럼(`*_lat/_lng`)은 거리·지오펜스 쿼리 대상이므로 인덱스(GiST) 설계를 `Job`/`MobilityPlan` 단계에서 함께 잡는다.

---

## 5. 외부 의존성 처리 전략 (Mock → 실연동)

| 의존성 | MVP 시작 | 실연동 전환 조건 |
|---|---|---|
| STT/TTS | 온디바이스 + Mock NLU | 사투리·소음 정확도 PoC(이슈 #5) 후 Cloud 폴백 |
| 지도(Naver) | 좌표 직접 입력/고정값 | 주소→좌표 변환 필요 시점 |
| NFC/BLE | QR+GPS만 | 현장 정확도 PoC(이슈 #4) 후 |
| PG/은행 지급 | Mock 어댑터(상태 머신만) | 전자금융 규제 검토(이슈 #2) 통과 후 |
| 본인인증 OTP | Mock 발송 | 인증 사업자 계약 후 |
| 외부 신고/지급 API | 미연동 | 대행 가능 범위 확정(이슈 #7) 후 |

**원칙**: 모든 외부 연동은 NestJS provider 인터페이스 + 환경별 구현 주입. 실연동 교체가 비즈니스 로직을 건드리지 않게 한다.

---

## 6. 테스트 전략 (TRD §12 매핑)

| 영역 | 마일스톤 | 핵심 테스트 |
|---|---|---|
| 접근성 | M3 | TalkBack, 200% 글꼴, 고대비, 큰 터치 |
| 음성 | M3 | 사투리·저속 발화·잡음·재확인 흐름 |
| 매칭 | M4 | 거리·시간·작업강도·통근·복지 룰 경계값 |
| 통근 | M5 | QR/NFC/GPS/BLE 조합, 미탑승, 지연 |
| 출근 | M5 | 지오펜스 오차, QR 누락, 시간대 검증 |
| 지급 | M6 | 세금 계산, 지급 실패, 재시도, **멱등성** |
| 대시보드 | M8 | 실시간 지표, 보고서 수치 정합성 |
| 보안 | M1·M6·M9 | 계좌 토큰화, 권한 분리, 감사 로그 |

**솔로 개발 최소선**: 도메인 룰(매칭 점수, 지급 계산, 출근 검증 점수, 멱등성)은 단위 테스트 필수. 앱은 핵심 흐름 1개씩 수동/계측 테스트로 시작.

---

## 7. 리스크 → 구현 대응 매핑 (PRD §13)

| 리스크 | 구현 대응 | 마일스톤 |
|---|---|---|
| 시니어 단독 사용 실패 | 음성·TTS·큰 버튼·반복 알림, 키오스크 옵션 | M3 |
| STT 사투리 정확도 | 지역어 사전·후보 선택·클라우드 폴백 | M3 + PoC |
| 통근 확인 누락 | QR/NFC/GPS/BLE 복수 신호 | M5 |
| 자동 지급 실패 | 멱등키·재시도 큐·실패 알림·보류 표시 | M6·M9 |
| 복지 안내 오해 | "자격 판정 아님" 고지, 룰 버전 표시 | M6 |
| 법적 사업 지위 불명확 | Mock 유지 + 로드맵 Phase 0 법무 게이트 | M6(차단) |

---

## 8. 미해결 이슈와 구현 차단점 (TRD §14)

이슈들은 **코드보다 앞서 풀려야 하는 게이트**다. 미해결 시 해당 구간은 Mock으로 진행하고 실연동을 차단한다.

| # | 이슈 | 차단되는 구현 | 우회(MVP) |
|---|---|---|---|
| 1 | 직업정보제공/직업소개 사업 지위 | 서비스 출시 자체 | PoC/CBT는 가능, 상용 전 확정 |
| 2 | 자동 지급 전자금융 규제 | M6 실지급 연동 | Mock 어댑터 |
| 3 | B2G 보고서 양식 표준화 | M8 리포트 양식 | 일반 CSV/PDF로 시작 |
| 4 | QR/NFC/GPS 현장 정확도 | M5 NFC/BLE | QR+GPS 우선 |
| 5 | STT 사투리·소음 정확도 | M3 NLU 정확도 | 규칙+사전, 재확인 흐름 |
| 6 | 복지 위험 룰 연도별 업데이트 | M6 룰 운영 | `WelfareRule` 버전 테이블 |
| 7 | 외부 신고·지급 API 대행 범위 | 지급 후속 자동화 | 미연동 |

---

## 9. 권장 진행 순서 요약 (솔로/소규모)

```text
M0 기반 ─> M1 인증/프로필 ─> M2 공고 ─> M3 음성접수 ─> M4 매칭(=관통 1차 완성)
                                                          │
                                          ┌───────────────┴───────────────┐
                                          ▼                               ▼
                                  M5 통근/출근 ─> M6 지급          (앱 UX 다듬기 병행)
                                          │
                                          ▼
                                  M7 신뢰/위험 ─> M8 대시보드 ─> M9 예외/관측성 하드닝
```

- **첫 데모 목표(M0~M4)**: "음성으로 신청 → 후보 카드 → 신청·확정"까지 보여주는 것. 정부지원·B2G 설득의 1차 무기.
- **완결 데모 목표(~M6)**: "통근·출근·근무 완료·지급(Mock)"까지 한 줄기 관통. North Star "자동 근무 완료 건수" 계측 시작.
- **운영 데모 목표(~M9)**: 기관 대시보드 + 자동화 예외 처리까지. B2G 유상 PoC 준비 완료.

---

## 10. 완료 기준 (Definition of Done) 체크

각 마일스톤은 아래를 만족할 때 "끝"이다.

- [ ] 관련 API가 인증·RBAC·구조화 로그를 통과한다
- [ ] 핵심 도메인 룰에 단위 테스트가 있다
- [ ] 외부 의존성은 인터페이스 뒤에 있고 Mock으로 동작한다
- [ ] 해당 구간 이벤트가 `AuditEvent`에 기록된다
- [ ] 데모 가능한 산출물이 staging에서 동작한다
- [ ] 관련 KPI 계측 포인트가 심어졌다

---

> 다음 단계: 이 실행 계획의 마일스톤을 사업/법무/출시 타임라인에 얹은 것이 `ROADMAP.md`다. 둘을 함께 읽으면 "무엇을 만드는가(이 문서)"와 "언제·왜 단계가 열리는가(로드맵)"가 맞물린다.
