import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { CreateJobDto } from './dto/create-job.dto';
import { JobResponseDto, type JobRow } from './dto/job-response.dto';
import { JobSummaryDto } from './dto/job-summary.dto';
import type { JobStatus, TransitionBy } from './enums/job.enums';
import { decideTransition, isTerminal } from './job.state-machine';
import { JobRepository } from './job.repository';
import { MAP_PROVIDER, type MapProvider } from './providers/map.provider';

/**
 * JobService (03_IMPL §M2.5) — 공고 생성/조회/종료 + 상태 전이 가드 일원화.
 *
 * - 외부 의존성(MapProvider, AuditService)은 포트로 주입.
 * - 좌표/상태 로직은 순수 함수(job.geo, job.state-machine)로 분리되어 있고 여기서 조립한다.
 * - DB 없는 환경 대응: Prisma 모킹으로 모든 경로 단위 테스트 가능.
 */
@Injectable()
export class JobService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly jobRepo: JobRepository,
    @Inject(MAP_PROVIDER) private readonly mapProvider: MapProvider,
  ) {}

  /** POST /v3/jobs (03_IMPL §M2.5.1). 작성자 employerId 는 컨트롤러(RBAC)에서 신뢰. */
  async create(employerId: string, dto: CreateJobDto): Promise<JobResponseDto> {
    // 1) 시간 역전 방어 (DTO 형식 통과 후 의미 검증, T2). HH:mm 문자열은 사전순=시간순.
    if (dto.endTime <= dto.startTime) {
      throw new BadRequestException('endTime must be after startTime');
    }

    // 2) 작성자 EmployerProfile 소유 확인 — 프로필이 없으면 공고 작성 불가.
    const employer = await this.prisma.employerProfile.findUnique({
      where: { userId: employerId },
    });
    if (!employer) {
      throw new ForbiddenException('employer profile not found for actor');
    }

    // 3) 픽업 일관성 (DTO 에서도 가능하나 service 에서 재확인, T4).
    if (dto.pickupRequired && !dto.pickup) {
      throw new BadRequestException('pickupRequired=true requires pickup coordinate');
    }

    // 4) 좌표 유효성 — MapProvider 포트 위임(국내 범위 밖이면 422, T5).
    const siteCheck = await this.mapProvider.validateCoordinate({
      lat: dto.site.lat,
      lng: dto.site.lng,
    });
    if (!siteCheck.valid) {
      throw new UnprocessableEntityException(siteCheck.reason ?? 'invalid site coordinate');
    }
    if (dto.pickup) {
      const pk = await this.mapProvider.validateCoordinate({
        lat: dto.pickup.lat,
        lng: dto.pickup.lng,
      });
      if (!pk.valid) {
        throw new UnprocessableEntityException(pk.reason ?? 'invalid pickup coordinate');
      }
    }

    // 5) program 연결 시 존재/기간 검증 (T11).
    if (dto.programId) {
      const prog = await this.prisma.b2GProgram.findUnique({ where: { id: dto.programId } });
      if (!prog) throw new BadRequestException('program not found');
      const start = toDateString(prog.periodStart);
      const end = toDateString(prog.periodEnd);
      if (dto.workDate < start || dto.workDate > end) {
        throw new BadRequestException('workDate outside program period');
      }
    }

    // 6) 엔티티 생성 (status=open). site_geog/pickup_geog 는 lat/lng 로부터
    //    ST_SetSRID(ST_MakePoint(lng,lat),4326)::geography 로 동기화한다(JobRepository.createWithGeog).
    const saved = await this.jobRepo.createWithGeog({
      employerId,
      programId: dto.programId ?? null,
      title: dto.title,
      workType: dto.workType,
      intensity: dto.intensity ?? 'medium',
      posture: dto.posture ?? 'mixed',
      loadWeight: dto.loadWeight ?? 'light',
      accessibilityTags: dto.accessibilityTags ?? [],
      wagePerDay: dto.wagePerDay,
      workDate: new Date(dto.workDate),
      startTime: dto.startTime,
      endTime: dto.endTime,
      headcount: dto.headcount,
      site: { lat: dto.site.lat, lng: dto.site.lng },
      siteAddress: dto.site.address ?? null,
      pickupRequired: dto.pickupRequired ?? false,
      pickup: dto.pickup ? { lat: dto.pickup.lat, lng: dto.pickup.lng } : null,
      pickupAddress: dto.pickup?.address ?? null,
      recurrenceRule: dto.recurrenceRule ?? null,
      sourceJobId: null,
      status: 'open',
    });

    // 7) 감사 로그 (job.created).
    await this.audit.record('job.created', 'Job', saved.id, { workType: saved.workType }, employerId);

    return JobResponseDto.from(saved);
  }

  /**
   * GET /v3/jobs/mine (03_IMPL §M2.3.4) — 내 공고 목록 요약(구인자 내비게이션).
   * employer 는 본인 공고만, system 은 전체. workDate desc → createdAt desc.
   * 공고별 application 카운트는 groupBy(jobId,status) 1회 집계로 N+1 을 피하고,
   * M4 데이터가 없으면 0 으로 디그레이드한다.
   */
  async listMine(actor: AuthUser): Promise<{ jobs: JobSummaryDto[] }> {
    const where = actor.role === 'system' ? {} : { employerId: actor.id };
    const rows = (await this.prisma.job.findMany({
      where,
      orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }],
    })) as unknown as JobRow[];

    // 공고별 신청 카운트(confirmed/applied) — 그룹 집계 1회.
    const counts = new Map<string, { confirmed: number; applied: number }>();
    const jobIds = rows.map((r) => r.id);
    if (jobIds.length > 0) {
      try {
        const grouped = (await this.prisma.application.groupBy({
          by: ['jobId', 'status'],
          where: { jobId: { in: jobIds }, status: { in: ['confirmed', 'applied'] } },
          _count: { _all: true },
        } as never)) as unknown as Array<{
          jobId: string;
          status: string;
          _count: { _all: number };
        }>;
        for (const g of grouped) {
          const c = counts.get(g.jobId) ?? { confirmed: 0, applied: 0 };
          if (g.status === 'confirmed') c.confirmed = g._count._all;
          else if (g.status === 'applied') c.applied = g._count._all;
          counts.set(g.jobId, c);
        }
      } catch {
        // M4 미가용/집계 실패 시 0 디그레이드.
      }
    }

    return {
      jobs: rows.map((row) => {
        const c = counts.get(row.id) ?? { confirmed: 0, applied: 0 };
        const dto = new JobSummaryDto();
        dto.id = row.id;
        dto.title = row.title;
        dto.workType = row.workType;
        dto.workDate = toDateString(row.workDate);
        dto.startTime = row.startTime;
        dto.endTime = row.endTime;
        dto.status = row.status;
        dto.headcount = row.headcount;
        dto.confirmedCount = c.confirmed;
        dto.appliedCount = c.applied;
        return dto;
      }),
    };
  }

  /** GET /v3/jobs/{id} (03_IMPL §M2.5/§M2.3.2) — 단건 + 역할별 가시성. */
  async findById(id: string, actor: AuthUser): Promise<JobResponseDto> {
    const row = (await this.prisma.job.findUnique({ where: { id } })) as unknown as JobRow | null;
    if (!row) throw new NotFoundException('job not found');
    await this.assertVisible(row, actor);
    return JobResponseDto.from(row);
  }

  /** POST /v3/jobs/{id}/close (03_IMPL §M2.5.2) — employer 종료 = cancelled 전이 래퍼. 멱등. */
  async close(
    id: string,
    actor: AuthUser,
    _reason?: string,
  ): Promise<{ id: string; status: JobStatus; closedAt: string }> {
    const row = (await this.prisma.job.findUnique({ where: { id } })) as unknown as JobRow | null;
    if (!row) throw new NotFoundException('job not found');
    await this.assertOwnerOrSystem(row, actor);

    // 멱등: 이미 종단(cancelled/done)이면 전이 시도 없이 현재 상태 그대로 200 (T9).
    if (isTerminal(row.status)) {
      return { id: row.id, status: row.status, closedAt: toIso(row.updatedAt) };
    }

    const by: TransitionBy = actor.role === 'system' ? 'system' : 'employer';
    const updated = await this.applyTransition(row, 'cancelled', by);
    return {
      id: updated.id,
      status: updated.status,
      closedAt: toIso(updated.updatedAt),
    };
  }

  /**
   * 타 모듈(M4/M6)이 상태 전이를 요청하는 유일한 진입점 — 가드 일원화 (03_IMPL §M2.5.2).
   * 불법 전이는 409, 동일 상태는 멱등(noop).
   */
  async transition(id: string, to: JobStatus, _by: TransitionBy): Promise<void> {
    const row = (await this.prisma.job.findUnique({ where: { id } })) as unknown as JobRow | null;
    if (!row) throw new NotFoundException('job not found');
    await this.applyTransition(row, to, _by);
  }

  // --- 내부 헬퍼 ---

  /** 상태 전이 판정(순수 함수) → 영속화 → 감사. 멱등/불법(409) 처리 일원화. */
  private async applyTransition(row: JobRow, to: JobStatus, by: TransitionBy): Promise<JobRow> {
    const decision = decideTransition(row.status, to);
    if (decision.kind === 'noop') {
      return row; // 멱등: done/cancelled 재호출 등 (T9)
    }
    if (decision.kind === 'illegal') {
      throw new ConflictException(`illegal transition: ${decision.from} -> ${decision.to}`); // T10
    }
    const updated = (await this.prisma.job.update({
      where: { id: row.id },
      data: { status: to },
    })) as unknown as JobRow;
    await this.audit.record(`job.${to}`, 'Job', row.id, { from: row.status, by });
    return updated;
  }

  /**
   * 역할별 가시성 (03_IMPL §M2.3.2):
   * - system: 전체.
   * - employer: 본인 공고만.
   * - agency_admin: 연결된 program 소속(같은 agency)만.
   * - senior(및 기타): 비노출(403). 매칭 후보는 M4 경로로만.
   */
  private async assertVisible(row: JobRow, actor: AuthUser): Promise<void> {
    if (actor.role === 'system') return;
    if (actor.role === 'employer') {
      if (row.employerId !== actor.id) throw new ForbiddenException('not your job');
      return;
    }
    if (actor.role === 'agency_admin') {
      if (!row.programId) throw new ForbiddenException('job not linked to a program');
      const prog = await this.prisma.b2GProgram.findUnique({ where: { id: row.programId } });
      const adminUser = await this.prisma.user.findUnique({ where: { id: actor.id } });
      if (!prog || !adminUser?.agencyId || prog.agencyId !== adminUser.agencyId) {
        throw new ForbiddenException('program not in your agency');
      }
      return;
    }
    throw new ForbiddenException('role cannot view job'); // senior 등 (T8)
  }

  /** close 권한: 소유 employer 또는 system 만 (T7). */
  private async assertOwnerOrSystem(row: JobRow, actor: AuthUser): Promise<void> {
    if (actor.role === 'system') return;
    if (actor.role === 'employer' && row.employerId === actor.id) return;
    throw new ForbiddenException('not allowed to close this job');
  }

  /**
   * 반복 공고(S) 복제 헬퍼 (03_IMPL §M2.5.3). 좌표/태그/조건 승계, work_date 갱신,
   * source_job_id 설정, status=open. 스케줄러는 후순위(미구현).
   */
  async cloneFrom(jobId: string, newWorkDate: string): Promise<JobResponseDto> {
    const src = (await this.prisma.job.findUnique({ where: { id: jobId } })) as unknown as JobRow | null;
    if (!src) throw new NotFoundException('source job not found');

    const saved = await this.jobRepo.createWithGeog({
      employerId: src.employerId,
      programId: src.programId ?? null,
      title: src.title,
      workType: src.workType,
      intensity: src.intensity,
      posture: src.posture,
      loadWeight: src.loadWeight,
      accessibilityTags: src.accessibilityTags ?? [],
      wagePerDay: src.wagePerDay,
      workDate: new Date(newWorkDate),
      startTime: src.startTime,
      endTime: src.endTime,
      headcount: src.headcount,
      site: { lat: src.siteLat, lng: src.siteLng },
      siteAddress: src.siteAddress ?? null,
      pickupRequired: src.pickupRequired,
      pickup:
        src.pickupLat != null && src.pickupLng != null
          ? { lat: src.pickupLat, lng: src.pickupLng }
          : null,
      pickupAddress: src.pickupAddress ?? null,
      recurrenceRule: src.recurrenceRule ?? null,
      sourceJobId: src.id,
      status: 'open',
    });

    await this.audit.record('job.created', 'Job', saved.id, { clonedFrom: src.id }, src.employerId);
    return JobResponseDto.from(saved);
  }
}

function toIso(v: Date | string): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

function toDateString(v: Date | string): string {
  if (typeof v === 'string') return v.slice(0, 10);
  return v.toISOString().slice(0, 10);
}
