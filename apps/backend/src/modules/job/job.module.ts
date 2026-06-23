import { Module } from '@nestjs/common';
import { JobController } from './job.controller';
import { JobService } from './job.service';
import { JobRepository } from './job.repository';
import { MAP_PROVIDER } from './providers/map.provider';
import { StubMapProvider } from './providers/stub-map.provider';

/**
 * JobModule — Job (M2, 03_IMPL §M2.4).
 *
 * 외부 의존성은 Port + DI 토큰으로 주입(00_BUILD_CONTEXT §4):
 * - MAP_PROVIDER → StubMapProvider (좌표 직접 입력/국내 유효성만; 실연동 시 NaverMapProvider 교체)
 *
 * PrismaService(글로벌 PrismaModule), AuditService(@Global AuditModule), JwtService(global)는
 * 그대로 주입받는다. JobService.transition() 을 export 해 M4/M6 이 상태 전이를 위임한다.
 */
@Module({
  controllers: [JobController],
  providers: [JobService, JobRepository, { provide: MAP_PROVIDER, useClass: StubMapProvider }],
  exports: [JobService],
})
export class JobModule {}
