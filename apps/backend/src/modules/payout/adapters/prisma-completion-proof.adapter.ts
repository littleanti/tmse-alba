import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import {
  type CompletionProofPort,
  type VerifiedCompletion,
} from '../ports/completion-proof.port';

interface ProofRow {
  id: string;
  applicationId: string;
  status: string;
}
interface AppRow {
  id: string;
  jobId: string;
  seniorId: string;
}
interface JobRow {
  id: string;
  employerId: string;
  wagePerDay: number;
  workDate: Date | string;
}

/**
 * PrismaCompletionProofAdapter (03_IMPL §M6.5) — M5 WorkCompletionProof(verified) 조회.
 * verified 가 아니거나 부존재면 null(호출부 409). 지급 사실(세전 일당/근무일/구인자)은
 * Application→Job 에서 가져온다(M2 wage_per_day = 세전 일당, work_date = 근무일).
 */
@Injectable()
export class PrismaCompletionProofAdapter implements CompletionProofPort {
  constructor(private readonly prisma: PrismaService) {}

  async getVerified(
    applicationId: string,
    completionProofId: string,
  ): Promise<VerifiedCompletion | null> {
    const proof = (await this.prisma.workCompletionProof.findUnique({
      where: { applicationId },
    })) as unknown as ProofRow | null;
    if (!proof || proof.id !== completionProofId || proof.status !== 'verified') return null;

    const app = (await this.prisma.application.findUnique({
      where: { id: applicationId },
    })) as unknown as AppRow | null;
    if (!app) return null;

    const job = (await this.prisma.job.findUnique({
      where: { id: app.jobId },
    })) as unknown as JobRow | null;
    if (!job) return null;

    return {
      applicationId,
      completionProofId,
      seniorId: app.seniorId,
      employerId: job.employerId,
      jobId: job.id,
      grossPerDay: Number(job.wagePerDay),
      workDate: job.workDate instanceof Date ? job.workDate : new Date(job.workDate),
    };
  }
}
