import { Injectable } from '@nestjs/common';
import type { TrustUpdatePort } from '../../attendance/ports/trust-update.port';
import { TrustService } from '../application/trust.service';

/**
 * TrustUpdatePortImpl (03_IMPL §M7.5.2) — M5 TrustUpdatePort 스텁(StubTrustUpdateAdapter) 실구현 교체.
 *
 * M5 AttendanceService 가 work_completion_proof=verified 도달 시(이미 1회 멱등) 호출한다.
 * 이는 'work.completed' 도메인 이벤트에 대응하며, 완료 +1·출근확인률 EWMA 로 TrustScore 를 증분 갱신한다.
 * AttendanceService 본문은 수정하지 않고 본 어댑터만 바인딩한다.
 */
@Injectable()
export class TrustUpdatePortImpl implements TrustUpdatePort {
  constructor(private readonly trust: TrustService) {}

  async onWorkCompleted(seniorId: string, _applicationId: string, score: number): Promise<void> {
    await this.trust.onWorkCompleted(seniorId, score);
  }
}
