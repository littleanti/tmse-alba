import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';

/**
 * AuditModule — 감사 이벤트 (M1 에서 인증·프로필·계좌 이벤트 기록, M9 전 구간 확장).
 * @Global 로 등록해 후속 마일스톤 모듈이 AuditService 를 직접 주입할 수 있게 한다.
 */
@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
