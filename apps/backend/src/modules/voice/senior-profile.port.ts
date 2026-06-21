import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { NluContext } from './nlu/nlu.provider';

/**
 * SeniorProfilePort (03_IMPL §M3.6) — M1 소유 SeniorProfile 을 NLU 컨텍스트로 read-only 로드.
 * M3 는 SeniorProfile 을 소유하지 않으므로 읽기만 한다. 프로필이 없으면 빈 컨텍스트로 디그레이드.
 * DB 없는 환경에서도 단위 테스트가 가능하도록 Prisma 를 주입받아 모킹한다.
 */
export const SENIOR_PROFILE_PORT = Symbol('SENIOR_PROFILE_PORT');

export interface SeniorProfilePort {
  loadNluContext(userId: string): Promise<NluContext>;
}

@Injectable()
export class PrismaSeniorProfilePort implements SeniorProfilePort {
  constructor(private readonly prisma: PrismaService) {}

  async loadNluContext(userId: string): Promise<NluContext> {
    const profile = await this.prisma.seniorProfile.findUnique({ where: { userId } });
    if (!profile) {
      return { homeLat: null, homeLng: null, preferredTimeWindows: [], avoidWorkTypes: [] };
    }
    const windows = Array.isArray(profile.preferredTimeWindows)
      ? (profile.preferredTimeWindows as unknown[]).map((w) => JSON.stringify(w))
      : [];
    return {
      homeLat: profile.homeLat ?? null,
      homeLng: profile.homeLng ?? null,
      preferredTimeWindows: windows,
      avoidWorkTypes: Array.isArray(profile.avoidWorkTypes) ? profile.avoidWorkTypes : [],
    };
  }
}
