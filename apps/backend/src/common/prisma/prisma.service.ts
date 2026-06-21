import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Prisma 클라이언트 래퍼.
 * DB 가 없는 환경에서도 부트스트랩이 깨지지 않도록 $connect 실패를 흡수한다.
 * (실제 쿼리 시점에 연결 오류가 표면화되며, health 인디케이터가 이를 503 으로 보고한다.)
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
    } catch (err) {
      this.logger.warn(
        `Prisma $connect 실패 — DB 없이 부팅을 계속합니다: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.$disconnect();
    } catch {
      // 연결된 적 없으면 무시
    }
  }
}
