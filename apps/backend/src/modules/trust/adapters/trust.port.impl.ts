import { Injectable } from '@nestjs/common';
import type { TrustPort, TrustSnapshot } from '../../match/ports/trust.port';
import { TrustService } from '../application/trust.service';
import { RiskService } from '../application/risk.service';

/**
 * TrustPortImpl (03_IMPL §M7.5.4) — M4 TrustPort 스텁(StubTrustAdapter) 실구현 교체.
 *
 * MatchModule 의 HardFilterService/ScoringService 본문은 수정하지 않고 본 어댑터만 바인딩한다.
 * - score: TrustScore.score(이력 없으면 중립 0.5) → ScoringService 의 trust_score(0.10 가중) 입력.
 * - isRestricted: 정책상 일시 제한(restriction_until > now) 또는 attendance/mobility/safety 활성 block
 *   신호 존재 → 매칭 하드 블록(03_IMPL §M7.5.4). (T4·T5)
 *
 * 주의: Match 의 TrustPort.getSnapshot 은 jobId 를 받지 않으므로(후보 무관 전면 차단 시맨틱),
 * block 판정은 공고 무관(jobId=null) 신호 + 정책 제한으로 한정한다. 공고 한정 block 은 별도 경로.
 */
@Injectable()
export class TrustPortImpl implements TrustPort {
  constructor(
    private readonly trust: TrustService,
    private readonly risk: RiskService,
  ) {}

  async getSnapshot(seniorId: string): Promise<TrustSnapshot> {
    const score = await this.trust.getScoreValue(seniorId);
    const restricted = await this.trust.isRestricted(seniorId);
    // 공고 무관 활성 block 신호(예: repeated_no_show → block_match)도 전면 차단으로 본다.
    const blockedByRisk = await this.risk.hasActiveBlock(seniorId, null, [
      'attendance',
      'mobility',
      'safety',
    ]);
    return {
      score,
      band: bandOf(score),
      isRestricted: restricted || blockedByRisk,
    };
  }
}

/** Match band 매핑(03_IMPL §M4.5 low/mid/high). 0.3/0.7 경계. */
function bandOf(score: number): TrustSnapshot['band'] {
  if (score >= 0.7) return 'high';
  if (score >= 0.3) return 'mid';
  return 'low';
}
