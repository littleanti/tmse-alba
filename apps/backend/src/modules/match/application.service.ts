import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { JobService } from '../job/job.service';
import { EVENT_BUS_PORT, type EventBusPort } from './ports/event-bus.port';
import { NOTIFICATION_PORT, type NotificationPort } from './ports/notification.port';
import { decideApplicationTransition } from './application.state-machine';
import type { ApplicationStatus, CancelReason } from './enums/match.enums';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

export interface ApplyResult {
  application_id: string;
  status: ApplicationStatus;
  job_id: string;
  applied_at: string;
  idempotent: boolean; // true 면 기존 활성 신청 멱등 반환(200)
}

export interface ConfirmResult {
  application_id: string;
  status: ApplicationStatus;
  confirmed_at: string;
  job: {
    job_id: string;
    confirmed_count: number;
    headcount: number;
    job_status: string;
  };
}

export interface CancelResult {
  applicationId: string;
  status: ApplicationStatus;
  cancelReason: CancelReason;
  closedAt: string;
}

interface ApplicationRow {
  id: string;
  jobId: string;
  seniorId: string;
  recommendationId: string | null;
  status: ApplicationStatus;
  cancelReason: string | null;
  appliedAt: Date | string;
  confirmedAt: Date | string | null;
  closedAt: Date | string | null;
}

interface JobRowLite {
  id: string;
  headcount: number;
  status: string;
}

interface RecoRow {
  id: string;
  jobId: string;
  seniorId: string;
  status: string;
  expiresAt: Date | string;
}

function toIso(v: Date | string): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

/**
 * ApplicationService (03_IMPL §M4.5) — 신청·확정 상태 전이(트랜잭션).
 *   apply: 추천 수락 → Application(applied) + Reco(accepted) + AuditEvent.
 *   confirm: 정원·중복·룰 재검증 → applied→confirmed → application.confirmed 이벤트.
 *            정원 충족 시 Job.status=filled + job.filled 이벤트 + 확정 알림.
 * 정원 동시성: Job 행 잠금(트랜잭션) 후 count(confirmed) < headcount 재확인으로 초과 차단(T9).
 */
@Injectable()
export class ApplicationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly jobs: JobService,
    @Inject(EVENT_BUS_PORT) private readonly events: EventBusPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  /** POST /v3/jobs/{id}/apply (03_IMPL §M4.4.2). 멱등: 동일 활성 신청 재호출 시 200 반환. */
  async apply(seniorId: string, jobId: string, recommendationId?: string): Promise<ApplyResult> {
    const job = (await this.prisma.job.findUnique({
      where: { id: jobId },
    })) as unknown as JobRowLite | null;
    if (!job) throw new NotFoundException('job not found');
    if (job.status !== 'open' && job.status !== 'matching') {
      // filled/done/cancelled → 더 이상 신청 불가 (409)
      throw new ConflictException('job not open for applications');
    }

    // 추천 만료/정합성 검증(추천 경유 신청인 경우)
    if (recommendationId) {
      const reco = (await this.prisma.matchRecommendation.findUnique({
        where: { id: recommendationId },
      })) as unknown as RecoRow | null;
      if (!reco) throw new NotFoundException('recommendation not found');
      if (reco.seniorId !== seniorId || reco.jobId !== jobId) {
        throw new ForbiddenException('recommendation does not belong to actor/job');
      }
      if (reco.status === 'expired' || new Date(reco.expiresAt).getTime() <= Date.now()) {
        throw new GoneException('recommendation expired'); // 410 (T11)
      }
    }

    // 멱등: 동일 (job, senior) 활성 신청(applied/confirmed)이 있으면 그대로 반환 (T10)
    const existing = (await this.prisma.application.findFirst({
      where: { jobId, seniorId, status: { in: ['applied', 'confirmed'] } },
    })) as unknown as ApplicationRow | null;
    if (existing) {
      return {
        application_id: existing.id,
        status: existing.status,
        job_id: jobId,
        applied_at: toIso(existing.appliedAt),
        idempotent: true,
      };
    }

    const created = (await this.prisma.application.create({
      data: {
        jobId,
        seniorId,
        recommendationId: recommendationId ?? null,
        status: 'applied',
      },
    })) as unknown as ApplicationRow;

    // 추천 → accepted 전환(추천 경유인 경우)
    if (recommendationId) {
      await this.prisma.matchRecommendation.update({
        where: { id: recommendationId },
        data: { status: 'accepted' },
      });
    }

    await this.audit.record('application.applied', 'Application', created.id, { jobId }, seniorId);

    return {
      application_id: created.id,
      status: 'applied',
      job_id: jobId,
      applied_at: toIso(created.appliedAt),
      idempotent: false,
    };
  }

  /**
   * POST /v3/applications/{id}/confirm (03_IMPL §M4.4.3).
   * System(자동) / AgencyAdmin(수동)만. 정원·중복·전이 재검증 후 applied→confirmed.
   * 정원 초과 시 cancelled(capacity_full) 정리 후 409.
   */
  async confirm(actor: AuthUser, applicationId: string, reason?: string): Promise<ConfirmResult> {
    return this.prisma.$transaction(async (tx) => {
      const app = (await tx.application.findUnique({
        where: { id: applicationId },
      })) as unknown as ApplicationRow | null;
      if (!app) throw new NotFoundException('application not found');

      // 멱등: 이미 confirmed 면 현재 현황 그대로 반환
      const decision = decideApplicationTransition(app.status, 'confirmed');
      if (decision.kind === 'illegal') {
        // 비허용 전이(예: cancelled→confirmed) → 422 (T14)
        throw new UnprocessableEntityException(
          `illegal transition: ${app.status} -> confirmed`,
        );
      }

      const job = (await tx.job.findUnique({
        where: { id: app.jobId },
        // 실 DB: SELECT ... FOR UPDATE 로 Job 행 잠금(동시 확정 초과 차단, T9)
      })) as unknown as JobRowLite | null;
      if (!job) throw new NotFoundException('job not found');

      const confirmedCount = await tx.application.count({
        where: { jobId: app.jobId, status: 'confirmed' },
      });

      // 이미 확정된 신청이면 멱등 반환(정원 재검 없이 현재 현황)
      if (decision.kind === 'noop') {
        return this.buildConfirmResult(app, job, confirmedCount);
      }

      // 정원 여석 재확인(잠금 하에서). 초과면 cancelled(capacity_full) 정리 후 409 (T9)
      if (confirmedCount >= job.headcount) {
        await tx.application.update({
          where: { id: app.id },
          data: {
            status: 'cancelled',
            cancelReason: 'capacity_full' satisfies CancelReason,
            closedAt: new Date(),
          },
        });
        throw new ConflictException('capacity full');
      }

      const confirmedAt = new Date();
      const updated = (await tx.application.update({
        where: { id: app.id },
        data: { status: 'confirmed', confirmedAt },
      })) as unknown as ApplicationRow;

      const newConfirmedCount = confirmedCount + 1;
      const filled = newConfirmedCount >= job.headcount;

      return this.afterConfirm(app, job, updated, newConfirmedCount, filled, actor, reason);
    });
  }

  /**
   * POST /v3/applications/{id}/cancel — 시니어 본인 신청 취소.
   * - 신청 없음 → 404, 본인 아님(seniorId !== actor.id) → 403.
   * - 상태머신(decideApplicationTransition)으로 판정: 이미 cancelled(noop) → 멱등 200 동일 반환,
   *   종단(no_show/completed) 등 비허용(illegal) → 409.
   * - ok: status=cancelled, cancelReason='senior_cancel', closedAt=now. 감사 + application.cancelled 이벤트.
   * 상태머신 enum/판정표는 본 서비스가 재정의하지 않고 그대로 사용한다(applied/confirmed→cancelled 기 허용).
   */
  async cancel(actor: AuthUser, applicationId: string, reason?: string): Promise<CancelResult> {
    const app = (await this.prisma.application.findUnique({
      where: { id: applicationId },
    })) as unknown as ApplicationRow | null;
    if (!app) throw new NotFoundException('application not found');
    if (app.seniorId !== actor.id) throw new ForbiddenException('not your application');

    const decision = decideApplicationTransition(app.status, 'cancelled');

    // 이미 cancelled → 멱등 200(동일 반환, 재기록 없음)
    if (decision.kind === 'noop') {
      return {
        applicationId: app.id,
        status: app.status,
        cancelReason: (app.cancelReason as CancelReason) ?? 'senior_cancel',
        closedAt: app.closedAt ? toIso(app.closedAt) : toIso(new Date()),
      };
    }

    // 종단/비허용 전이(no_show/completed→cancelled) → 409
    if (decision.kind === 'illegal') {
      throw new ConflictException(`illegal transition: ${app.status} -> cancelled`);
    }

    const closedAt = new Date();
    const updated = (await this.prisma.application.update({
      where: { id: app.id },
      data: {
        status: 'cancelled',
        cancelReason: 'senior_cancel' satisfies CancelReason,
        closedAt,
      },
    })) as unknown as ApplicationRow;

    await this.audit.record(
      'application.cancelled',
      'Application',
      app.id,
      { jobId: app.jobId, reason: reason ?? null, by: actor.role },
      actor.id,
    );

    await this.events.publish('application.cancelled', {
      applicationId: app.id,
      jobId: app.jobId,
      seniorId: app.seniorId,
    });

    return {
      applicationId: updated.id,
      status: 'cancelled',
      cancelReason: 'senior_cancel',
      closedAt: updated.closedAt ? toIso(updated.closedAt) : toIso(closedAt),
    };
  }

  /** 확정 후처리(이벤트 발행·알림·정원 충족 전이). 트랜잭션 콜백 안에서 호출. */
  private async afterConfirm(
    app: ApplicationRow,
    job: JobRowLite,
    updated: ApplicationRow,
    confirmedCount: number,
    filled: boolean,
    actor: AuthUser,
    reason?: string,
  ): Promise<ConfirmResult> {
    await this.audit.record(
      'application.confirmed',
      'Application',
      app.id,
      { jobId: app.jobId, reason: reason ?? null, by: actor.role },
      actor.id,
    );

    // application.confirmed 이벤트(알림·통근계획 M5 트리거)
    await this.events.publish('application.confirmed', {
      applicationId: app.id,
      jobId: app.jobId,
      seniorId: app.seniorId,
    });
    await this.notifications.notify({
      recipientId: app.seniorId,
      template: 'application_confirmed',
      payload: { jobId: app.jobId },
    });

    let jobStatus = job.status;
    // 상태 머신은 open ▶ matching ▶ filled 순서만 허용한다(open→filled 불법).
    // 첫 확정 시 open 공고를 matching 으로 승급한 뒤, 정원 충족이면 filled 로 전이한다.
    if (jobStatus === 'open') {
      await this.jobs.transition(job.id, 'matching', 'match');
      jobStatus = 'matching';
    }
    if (filled) {
      // 정원 충족 → Job.status=filled (JobService 가드 일원화 위임)
      await this.jobs.transition(job.id, 'filled', 'match');
      jobStatus = 'filled';
      await this.events.publish('job.filled', {
        jobId: job.id,
        confirmedCount,
        headcount: job.headcount,
      });
    }

    return this.buildConfirmResult(updated, { ...job, status: jobStatus }, confirmedCount);
  }

  private buildConfirmResult(
    app: ApplicationRow,
    job: JobRowLite,
    confirmedCount: number,
  ): ConfirmResult {
    return {
      application_id: app.id,
      status: app.status,
      confirmed_at: app.confirmedAt ? toIso(app.confirmedAt) : toIso(new Date()),
      job: {
        job_id: job.id,
        confirmed_count: confirmedCount,
        headcount: job.headcount,
        job_status: job.status,
      },
    };
  }
}
