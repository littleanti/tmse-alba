# M9 — 운영 하드닝 (03_IMPL §M9.9 / §M9.10 / TRD §13)

이 문서는 M9 "자동화 예외·관측성 하드닝"의 운영 절차를 코드로 표현 가능한 범위 + 운영 정책으로 명시한다.
이 개발 환경은 Docker/DB/Redis/외부 채널이 없으므로(00_BUILD_CONTEXT §1), 실행 가능한 부분은 Port + Mock/인메모리로,
실행 불가한 인프라 절차는 본 문서·설정(.env.example)·마이그레이션 SQL 주석으로 표준화한다.

## 1. 국내 리전 고정
- 클라우드 리전을 국내(예: 서울 `ap-northeast-2`)로 고정한다. `CLOUD_REGION` 환경변수로 선언.
- 데이터·백업·로그 모두 국내 리전에 둔다. prod 배포 파이프라인은 국내 리전 외 배포를 차단한다.

## 2. 환경 분리 (dev / staging / prod)
- DB·Redis·시크릿(JWT/OTLP/알림 채널)을 환경별로 완전 분리한다. staging/prod 값은 GitHub Environments Secrets 로 주입(.env.example 참조).
- `NODE_ENV` 로 동작을 분기한다:
  - OTel exporter: dev=Console, staging/prod=OTLP(`OTEL_EXPORTER_OTLP_ENDPOINT`). (`src/instrumentation.ts`)
  - 강제 실패 주입(`AUTOMATION_INJECT_FAILURES`)은 prod 에서 무시(`FailureInjector.enabledTypes`).

## 3. PostgreSQL PITR (Point-In-Time Recovery)
- WAL 아카이빙 + 자동 스냅샷을 활성화한다(관리형 PG 의 PITR 옵션).
- 분기 1회 복구 리허설: 임의 시점으로 복구 → 무결성 검증 → 결과 기록. 리허설 절차는 운영 런북에 둔다.
- 감사 테이블(`audit_event`)은 INSERT-only(아래 5) 이므로 복구 후에도 이력 불변성이 유지된다.

## 4. Redis 큐 모니터링
- 큐 길이·실패율·DLQ 알람. 본 환경은 Redis 없음 → 인메모리 어댑터가 BullMQ 의미를 모사한다
  (`InMemoryRetryQueueAdapter`, `InMemoryPayoutQueueAdapter`).
- `retry_backlog` 게이지를 OTel 로 노출한다(`MetricsService.setRetryBacklog`). 대시보드 Automation 화면 카드에 바인딩.

## 5. 감사 변조 방지 (INSERT-only)
- `audit_event` 는 INSERT 만 허용한다. UPDATE/DELETE 는 DB 권한으로 차단한다(마이그레이션 주석의 `REVOKE UPDATE, DELETE`).
- 애플리케이션 코드에는 `audit_event` 의 update/delete 경로가 존재하지 않는다(AuditService 는 create 만 호출).
- 원본 payload 는 저장하지 않고 SHA-256 `payload_hash` 만 보관한다 → 변조 시 해시 불일치로 검출(payload-hasher).

## 6. 로그 PII 마스킹
- `PiiMaskMiddleware` 가 전 경로 요청 로그에 마스킹(maskPII)을 적용한다(전화/계좌/좌표/이름/이메일 등).
- 감사·해시 입력도 동일 `maskPII` 규칙을 거친 뒤에만 직렬화·해시한다(평문 PII 비노출).

## 7. WelfareRule 버전 관리
- `WelfareRule.version` 변경 시 `RULE_CHANGED` 감사 이벤트를 기록하고 이전 버전은 불변 보관한다.
  - 룰 로더(`WelfareRuleRepository.resolve`)는 (year, rule_key) 의 최신 version 을 선택하되 과거 version 행을 삭제/수정하지 않는다.
  - 룰 의존 사건(지급/복지/룰변경)의 `AuditEvent.rule_version` 에 적용 버전을 스냅샷한다.

## 8. 자동화 실패 → 재시도/알림/정책조정 (운영 흐름)
- 분류 5종: stt / mobility / attendance / payout / welfare (`AutomationFailureType`).
- 멱등 재시도: `idempotency_key`(지급은 `application_id:completion_proof_id`) 로 중복 적재 차단, 지수 백오프.
- 한도 초과 → `escalated` + critical 알림. 비재시도성(계좌오류 등) → 즉시 `held`.
- 동일 `cause_key` 임계(`AUTOMATION_POLICY_REVIEW_THRESHOLD`, 기본 5) 초과 → `policy_review=true` → 대시보드 '정책값 조정 후보'.
- 장애 알림 라우팅(§M9.5.5): 지급=Slack/Webhook+배너(critical), 외부 API=Slack/Webhook(warn→critical), 알림 실패=배너/로그(채널 자체 회피).
- 알림 채널 자체 실패는 같은 채널로 재전송하지 않고 안전 채널(배너/로그)로만 1회 기록한다(무한루프 방지).

## 9. 관측 지표 (OTel)
- `automation_rate`(stage 별/전체), `payout_success_rate`(provider), `no_show_rate`(program_id): 파생 비율 게이지.
- `automation_failures_total`(type, cause_key): 누적 카운터. `retry_backlog`(queue): 게이지.
- `correlation_id = trace_id` 로 `AuditEvent` ↔ 트레이스를 연결해 실패 한 건을 끝까지 추적한다.
- 대시보드 연동: M8 Automation 화면 카드(자동화율/지급률/노쇼율 + 실패/재시도/정책조정 후보)에 바인딩.

## 10. 실연동 전환 (Port 교체만)
| 의존성 | MVP | 실연동 |
|---|---|---|
| 알림 채널 | `MockAlertChannelAdapter`(콘솔/메모리) | 운영 채널 URL 주입 → `AlertChannelPort` 어댑터 교체 |
| OTel Exporter | Console / no-op | OTLP 엔드포인트(Grafana/Tempo 등) |
| 재시도 큐 | `InMemoryRetryQueueAdapter` | BullMQ(Redis) 어댑터 |
| PG 실패 시뮬레이션 | Mock 어댑터 강제 실패 훅 | 실 PG 오류코드 → `cause_key` 정규화 매핑 |

비즈니스 로직(분류·집계·정책 플래그·해시·무한루프 방지)은 어댑터 교체와 무관하게 불변이다.
