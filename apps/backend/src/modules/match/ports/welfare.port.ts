/**
 * WelfarePort (03_IMPL §M4.5) — M6 복지·컴플라이언스 엔진 소유. 본 마일스톤은 스텁 주입.
 * 복지 차단(isBlocked)은 하드 블록, safetyScore 는 welfare_safety_score 점수 입력이다.
 * M6 에서 어댑터만 교체한다(서비스 본문 수정 금지).
 */
import type { JobView } from '../scoring/job-view';

export const WELFARE_PORT = Symbol('WELFARE_PORT');

export interface WelfareSnapshot {
  safetyScore: number; // 0..1 (높을수록 안전)
  isBlocked: boolean; // 복지 위험 차단 상태 → 하드 블록
  ruleVersion: string;
}

export interface WelfarePort {
  getSnapshot(seniorId: string, job: JobView): Promise<WelfareSnapshot>;
}
