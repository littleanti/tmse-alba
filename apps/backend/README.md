# @tmse/backend — 틈새알바 v3 백엔드

NestJS 모듈러 모놀리식. 12개 도메인 모듈(빈 골격) + 공통 Gateway 레이어(JWT 인증/RBAC/Rate limit/구조화 로그/예외 필터) + Health + Prisma + OpenTelemetry.

## 명령어 (루트에서 워크스페이스 위임)

```bash
npm install                       # 루트 1회 (워크스페이스 전체)
npm run build:backend             # nest build
npm run test:backend              # jest 단위 테스트 (DB/Redis 불필요)
npm run lint:backend              # eslint
npm run --workspace apps/backend prisma:generate  # prisma client 생성 시도(실패해도 빌드 무관)
```

## OpenTelemetry 선로드

`instrumentation.ts` 는 `main.ts` 보다 먼저 로드되어야 자동 계측이 동작한다.

- prod: `node -r ./dist/instrumentation.js dist/main.js` (package.json `start`)
- dev(watch): `nest start --watch -e "node -r ./src/instrumentation.ts"`
- exporter: dev=Console, staging/prod=OTLP(`OTEL_EXPORTER_OTLP_ENDPOINT`)

## 엔드포인트

- `GET /v3/health` — `@Public`, Terminus 기반, DB(Prisma ping)/Redis(TCP PING) 인디케이터.
  DB/Redis 가 없으면 503 JSON, 정상이면 200 JSON 을 반환한다.

## 테스트 · 실 DB 메모

- 단위 테스트(`npm test`)는 Prisma/Redis 인디케이터를 모킹하여 DB 없이 통과한다.
- 실 DB 통합 테스트(`npm run test:int`)는 `infra/docker-compose.yml`로 PostGIS·Redis를 띄우고 `npx prisma migrate deploy` 후 실행한다.
  이 머신의 기동 절차(Docker PATH, Redis 16379 매핑)는 `docs/BUILD_CONTEXT.md §5`.
