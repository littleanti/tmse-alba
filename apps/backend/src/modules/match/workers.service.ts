import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { maskKoreanName } from './masking';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import type { ApplicationStatus } from './enums/match.enums';
import type { JobWorker, JobWorkersView, ProofStatus } from './dto/job-workers.dto';

interface JobRowLite {
  id: string;
  employerId: string;
  headcount: number;
}

interface AppRow {
  id: string;
  seniorId: string;
  status: ApplicationStatus;
  confirmedAt: Date | string | null;
}

interface ProofRow {
  applicationId: string;
  status: ProofStatus;
  verificationScore: unknown; // Decimal | number
}

interface UserRow {
  id: string;
  name: string | null;
}

/** 근무자 목록에 노출하는 application 상태(확정 이후 단계만). */
const WORKER_STATUSES: ApplicationStatus[] = ['confirmed', 'completed', 'no_show'];

function toNum(v: unknown): number {
  return typeof v === 'number' ? v : Number(v);
}

function toIso(v: Date | string | null): string | null {
  if (v == null) return null;
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

/**
 * WorkersService (03_IMPL §M4.5) — GET /v3/jobs/{id}/workers.
 * 구인자 본인 공고 / agency_admin / system 만(타인 403, recommendations.service 의 assertVisible 패턴 재사용).
 * 시니어 PII 는 마스킹(이름·연락처 비노출). WorkCompletionProof 가 없으면 proofStatus/verificationScore=null.
 */
@Injectable()
export class WorkersService {
  constructor(private readonly prisma: PrismaService) {}

  async forJob(jobId: string, actor: AuthUser): Promise<JobWorkersView> {
    const job = (await this.prisma.job.findUnique({
      where: { id: jobId },
    })) as unknown as JobRowLite | null;
    if (!job) throw new NotFoundException('job not found');
    this.assertVisible(job, actor);

    // confirmed/completed/no_show 만, confirmedAt asc 정렬.
    const apps = (await this.prisma.application.findMany({
      where: { jobId, status: { in: WORKER_STATUSES } },
      orderBy: { confirmedAt: 'asc' },
    })) as unknown as AppRow[];

    const confirmedCount = apps.filter((a) => a.status === 'confirmed').length;

    // 시니어 이름(마스킹용) + 근무 완료 증빙 로드.
    const seniorIds = [...new Set(apps.map((a) => a.seniorId))];
    const appIds = apps.map((a) => a.id);

    const users =
      seniorIds.length > 0
        ? ((await this.prisma.user.findMany({
            where: { id: { in: seniorIds } },
          })) as unknown as UserRow[])
        : [];
    const nameById = new Map(users.map((u) => [u.id, u.name]));

    const proofs =
      appIds.length > 0
        ? ((await this.prisma.workCompletionProof.findMany({
            where: { applicationId: { in: appIds } },
          })) as unknown as ProofRow[])
        : [];
    const proofByApp = new Map(proofs.map((p) => [p.applicationId, p]));

    const workers: JobWorker[] = apps.map((a) => {
      const proof = proofByApp.get(a.id) ?? null;
      return {
        applicationId: a.id,
        seniorMaskedName: maskKoreanName(nameById.get(a.seniorId)),
        applicationStatus: a.status,
        proofStatus: proof ? proof.status : null,
        verificationScore: proof ? +toNum(proof.verificationScore).toFixed(3) : null,
        confirmedAt: toIso(a.confirmedAt),
      };
    });

    return {
      jobId: job.id,
      headcount: job.headcount,
      confirmedCount,
      workers,
    };
  }

  private assertVisible(job: JobRowLite, actor: AuthUser): void {
    if (actor.role === 'system') return;
    if (actor.role === 'employer') {
      if (job.employerId !== actor.id) throw new ForbiddenException('not your job');
      return;
    }
    if (actor.role === 'agency_admin') return; // agency 스코프는 상위 가드와 동일 취급(recommendations.service 와 일관).
    throw new ForbiddenException('role cannot view workers');
  }
}
