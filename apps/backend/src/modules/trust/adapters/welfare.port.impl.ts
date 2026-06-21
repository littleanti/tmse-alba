import { Inject, Injectable, Logger } from '@nestjs/common';
import type { WelfarePort, WelfareSnapshot } from '../../match/ports/welfare.port';
import type { JobView } from '../../match/scoring/job-view';
import {
  WELFARE_PORT as M6_WELFARE_PORT,
  type WelfareLevel,
  type WelfarePort as M6WelfarePort,
} from '../../welfare/ports/welfare.port';
import { RiskService } from '../application/risk.service';
import { SafetyService } from '../application/safety.service';

/**
 * WelfarePortImpl (03_IMPL §M7.5.4) — M4 WelfarePort 스텁(StubWelfareAdapter) 실구현 교체.
 *
 * M6 복지 위험(WelfareService.evaluate)과 M7 안전(SafetyService.classifyWorkRisk) + welfare 활성
 * block 신호를 결합해 Match 의 welfare_safety_score(0.10 가중)와 하드 블록(isBlocked)을 산출한다.
 * MatchModule 의 HardFilterService/ScoringService 본문은 수정하지 않고 본 어댑터만 바인딩한다.
 *
 * - safetyScore: 복지 등급 + 작업 위험을 0~1(높을수록 안전)로 합성.
 * - isBlocked: 복지 near_limit(또는 welfare 활성 block 신호) 또는 작업 위험 block → 하드 블록.
 * 복지 평가 실패(룰 부재/DB 없음)는 흡수하고 중립값으로 폴백한다(부팅/요청 비파손).
 */
@Injectable()
export class WelfarePortImpl implements WelfarePort {
  private readonly logger = new Logger(WelfarePortImpl.name);

  constructor(
    @Inject(M6_WELFARE_PORT) private readonly welfare: M6WelfarePort,
    private readonly risk: RiskService,
    private readonly safety: SafetyService,
  ) {}

  async getSnapshot(seniorId: string, job: JobView): Promise<WelfareSnapshot> {
    const year = new Date().getFullYear();

    let welfareScore = 0.65; // 중립 폴백(복지 평가 불가 시)
    let ruleVersion = 'welfare-neutral';
    let welfareBlocked = false;
    try {
      const state = await this.welfare.evaluate(seniorId, year);
      welfareScore = welfareLevelScore(state.level);
      ruleVersion = `welfare-${state.ruleVersion}`;
      welfareBlocked = state.level === 'near_limit';
    } catch (err) {
      this.logger.debug(
        `welfare.evaluate 실패(중립 폴백): ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    // 작업 위험 — JobView 는 workIntensity 만 제공(자세/짐무게는 후보 SQL 비포함).
    // 가용 필드(강도)만으로 보수적으로 평가한다. 정밀 평가는 SafetyService.assessWork(공고 등록/확정 경로)가 담당.
    const workLevel = this.safety.classify({
      intensity: job.workIntensity ?? 'light',
      posture: 'mixed',
      loadWeight: 'light',
    });
    const workScore = workLevel === 'block' ? 0 : workLevel === 'warn' ? 0.4 : 1;

    // welfare 활성 block 신호(M7) 결합.
    const riskWelfareBlock = await this.risk.hasWelfareBlock(seniorId);

    return {
      safetyScore: clamp01(0.5 * welfareScore + 0.5 * workScore),
      isBlocked: welfareBlocked || riskWelfareBlock || workLevel === 'block',
      ruleVersion,
    };
  }
}

/** 복지 등급 → 안전 점수(높을수록 안전). near_limit 은 isBlocked 로 별도 차단. */
function welfareLevelScore(level: WelfareLevel): number {
  switch (level) {
    case 'safe':
      return 1;
    case 'caution':
      return 0.7;
    case 'warn':
      return 0.4;
    case 'near_limit':
      return 0.1;
    default:
      return 0.65;
  }
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}
