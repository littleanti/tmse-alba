import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditRepository } from './audit.repository';
import { AuditQueryDto } from './dto/audit-query.dto';

/**
 * AuditController (03_IMPL §M9.4.1) — GET /v3/audit/events.
 * 운영/관제용 read. AgencyAdmin 전용(senior/employer 는 RolesGuard 가 403).
 */
@Controller('v3/audit')
@Roles('agency_admin', 'system')
export class AuditController {
  constructor(private readonly repo: AuditRepository) {}

  @Get('events')
  async events(@Query() query: AuditQueryDto) {
    return this.repo.query(query);
  }
}
