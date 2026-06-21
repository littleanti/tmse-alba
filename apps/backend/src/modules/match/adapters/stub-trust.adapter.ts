import { Injectable } from '@nestjs/common';
import type { TrustPort, TrustSnapshot } from '../ports/trust.port';

/**
 * StubTrustAdapter (03_IMPL §M4.5/§M4.9) — M7 실구현 전 고정값 스텁.
 * 기본 {score:0.7, band:'mid', isRestricted:false}. 테스트는 경계값을 주입해
 * 하드 블록(isRestricted)·trust_score 분기를 검증한다.
 */
@Injectable()
export class StubTrustAdapter implements TrustPort {
  async getSnapshot(_seniorId: string): Promise<TrustSnapshot> {
    return { score: 0.7, band: 'mid', isRestricted: false };
  }
}
