import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JobService } from './job.service';
import { CreateJobDto } from './dto/create-job.dto';
import { CloseJobDto } from './dto/close-job.dto';

/**
 * /v3/jobs 컨트롤러 (03_IMPL §M2.3).
 * RBAC 는 글로벌 JwtAuthGuard(인증) + RolesGuard(@Roles) 가 강제한다.
 * 본인/가시성 스코프는 service 레이어에서 actor 기준으로 한 번 더 검증한다.
 */
@Controller('jobs')
export class JobController {
  constructor(private readonly jobs: JobService) {}

  /** POST /v3/jobs — 공고 생성. employer 본인 또는 system. */
  @Post()
  @HttpCode(201)
  @Roles('employer', 'system')
  async create(@CurrentUser() user: AuthUser | undefined, @Body() dto: CreateJobDto) {
    if (!user) throw new UnauthorizedException();
    return this.jobs.create(user.id, dto);
  }

  /**
   * GET /v3/jobs/mine — 내 공고 목록 요약(구인자 내비게이션).
   * ★ 반드시 @Get(':id') 보다 먼저 선언한다 — ':id' 의 ParseUUIDPipe 가 'mine' 을 400 으로 막기 때문.
   * employer 본인 공고만 / system 은 전체.
   */
  @Get('mine')
  @Roles('employer', 'system')
  async listMine(@CurrentUser() user: AuthUser | undefined) {
    if (!user) throw new UnauthorizedException();
    return this.jobs.listMine(user);
  }

  /** GET /v3/jobs/{id} — 단건 조회(역할별 가시성). employer/agency_admin/system. */
  @Get(':id')
  @Roles('employer', 'agency_admin', 'system')
  async findById(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.jobs.findById(id, user);
  }

  /** POST /v3/jobs/{id}/close — 공고 종료(멱등). employer 본인 또는 system. */
  @Post(':id/close')
  @HttpCode(200)
  @Roles('employer', 'system')
  async close(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CloseJobDto,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.jobs.close(id, user, dto.reason);
  }
}
