# LOG — 변경 이력 (Changelog)

이 파일은 `CLAUDE.md` GR-1의 기본 기록처다.

- 최신 항목을 **맨 위**에 둔다. `Dn`은 이 파일 안에서만 쓰는 일련번호(직전 최대 번호 + 1).
- 헤더: 착수 시 `## [Unreleased] — <작업일> · Dn. 제목` → github 푸시 커밋에서 `## [<푸시일>] — Dn. 제목`
  (작업일 ≠ 푸시일이면 `## [<푸시일>] — <작업일> · Dn. 제목`).
- 태그 `[feat]`/`[fix]`/`[test]`/`[docs]`/`[chore]`, 날짜는 항상 절대 날짜.
- 2026-12-06 이전 이력은 [`IMPLEMENTATION_NOTES.md`](./IMPLEMENTATION_NOTES.md)(보관)에 있다.

---

## [Unreleased] — 2026-12-06 · D1. CLAUDE.md 통합 — 원본 규칙 + `CLAUDE copy.md` 규칙 체계 병합

- `[docs]` · 2026-12-06 · 상태: `완료` (검증 비대상 — 규칙 문서만 변경, 코드 무변경)
- **배경**: 루트에 `CLAUDE.md`(프로젝트 전용, git 추적)와 `CLAUDE copy.md`(범용 템플릿, 미추적) 두 규칙 문서가 공존해
  어느 쪽이 유효한지 모호했다. 하나로 통합한다.
- **결정(사용자 선택)**:
  - 변경 이력 문서: `IMPLEMENTATION_NOTES.md` → **`LOG.md`로 전환**(`Dn` 번호 + push 날짜 릴리스 헤더). 기존 NOTES는 보관.
  - 검증 정책: 매 작업 검증 → **선별 검증**(마일스톤·커밋 직전·회귀 위험·요청 시). `완료(미검증)` 상태 허용.
  - 푸시: 사용자 요청 시 → **작업마다 커밋+푸시**(원격 설정 시).
  - copy에서 도입: Second Look(GR-2) · 적용 대상/제외 기준 · 문서별 착수/완료 표 · "바로 해줘"여도 ①② 생략 불가.
- **유지(원본에서 이관)**: 프로젝트 소개, 검증 통과 기준(DoD → GR-3), 환경·아키텍처 제약(→ GR-4), 커밋 규약(→ GR-5),
  IMPLEMENTATION↔PLAN drift 방지, 버그 조사 예외, 문서 지도, i18n·스크래치 규약.
- **통합 시 조정**: copy의 "네 문서(PRD·TRD·PLAN·LOG)"에 이 프로젝트의 구현 단일 진실원천인 `IMPLEMENTATION.md`를 더해
  **핵심 5문서**로 정의. 기타 문서(ROADMAP·BUILD_CONTEXT·WIREFRAME·VERIFICATION)는 바뀔 때만 갱신.
- **변경 파일**: `CLAUDE.md`(재작성), `docs/LOG.md`(신규), `docs/IMPLEMENTATION_NOTES.md`(보관 안내 헤더),
  `CLAUDE copy.md`(삭제 — 미추적 파일이라 git 이력에는 남지 않음).
- **문서 검토**: PRD 해당 없음 — 제품 요구 변경 없음 / TRD 해당 없음 — 설계·계약 변경 없음 /
  IMPLEMENTATION 해당 없음 — 작업 분해 변경 없음 / PLAN 해당 없음 — 마일스톤 항목 변경 없음.
- **릴리스**: 원격 저장소 미설정으로 푸시 없음 → 헤더는 `[Unreleased]` 유지.
