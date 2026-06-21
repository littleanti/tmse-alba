import { Injectable } from '@nestjs/common';
import type { WelfarePort, WelfareSnapshot } from '../ports/welfare.port';
import type { JobView } from '../scoring/job-view';

/**
 * StubWelfareAdapter (03_IMPL §M4.5/§M4.9) — M6 실구현 전 고정값 스텁.
 * 기본 {safetyScore:0.65, isBlocked:false, ruleVersion:'stub-2026'}. 테스트는 경계값을
 * 주입해 복지 차단(isBlocked)·welfare_safety_score 분기를 검증한다.
 */
@Injectable()
export class StubWelfareAdapter implements WelfarePort {
  async getSnapshot(_seniorId: string, _job: JobView): Promise<WelfareSnapshot> {
    return { safetyScore: 0.65, isBlocked: false, ruleVersion: 'stub-2026' };
  }
}
