import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditService } from './audit.service';
import { AuditRepository } from './audit.repository';
import { AuditController } from './audit.controller';
import { AuditInterceptor } from './audit.interceptor';
import { AuditListener } from './audit.listener';

/**
 * AuditModule — 감사 이벤트 (M1 에서 인증·프로필·계좌 이벤트 기록, M9 전 구간 확장).
 *
 * @Global 로 AuditService 를 노출해 전 모듈이 직접 주입한다(M1~M8 호환).
 * M9 가 추가:
 *  - AuditController(GET /v3/audit/events) + AuditRepository(read).
 *  - AuditInterceptor(APP_INTERCEPTOR, 동기 요청 경로 @Audit 자동 기록).
 *  - AuditListener(InProcessEventBus 구독, 비동기/큐/스케줄러 경로 기록).
 */
@Global()
@Module({
  controllers: [AuditController],
  providers: [
    AuditService,
    AuditRepository,
    AuditListener,
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
  exports: [AuditService, AuditRepository],
})
export class AuditModule {}
