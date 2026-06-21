import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';

import { PrismaModule } from './common/prisma/prisma.module';
import { EventsModule } from './common/events/events.module';
import { HealthModule } from './health/health.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { RequestLoggingInterceptor } from './common/interceptors/request-logging.interceptor';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

// 12 domain modules (M0 빈 골격)
import { AuthModule } from './modules/auth/auth.module';
import { VoiceModule } from './modules/voice/voice.module';
import { JobModule } from './modules/job/job.module';
import { MatchModule } from './modules/match/match.module';
import { MobilityModule } from './modules/mobility/mobility.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { WelfareModule } from './modules/welfare/welfare.module';
import { PayoutModule } from './modules/payout/payout.module';
import { TrustModule } from './modules/trust/trust.module';
import { B2gModule } from './modules/b2g/b2g.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { NotificationModule } from './modules/notification/notification.module';
import { AuditModule } from './modules/audit/audit.module';
import { ObservabilityModule } from './modules/observability/observability.module';
import { AutomationModule } from './modules/automation/automation.module';
import { PiiMaskMiddleware } from './common/logging/pii-mask.middleware';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env'] }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET') ?? 'dev-dummy-secret-change-me',
        signOptions: { expiresIn: config.get<string>('JWT_EXPIRES_IN') ?? '1d' },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: Number(config.get<string>('THROTTLE_TTL') ?? 60_000),
          limit: Number(config.get<string>('THROTTLE_LIMIT') ?? 100),
        },
      ],
    }),
    PrismaModule,
    EventsModule,
    HealthModule,
    // 도메인 모듈
    AuthModule,
    VoiceModule,
    JobModule,
    MatchModule,
    MobilityModule,
    AttendanceModule,
    WelfareModule,
    PayoutModule,
    TrustModule,
    B2gModule,
    DashboardModule,
    NotificationModule,
    AuditModule,
    ObservabilityModule,
    AutomationModule,
  ],
  providers: [
    // 가드 순서 주의: Throttler → JWT(인증) → Roles(RBAC)
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: RequestLoggingInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  /** 로그 PII 마스킹 미들웨어를 전 경로에 적용한다(03_IMPL §M9.10 운영 하드닝). */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(PiiMaskMiddleware).forRoutes('*');
  }
}
