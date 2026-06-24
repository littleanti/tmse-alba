import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { JobWorkType } from '../job/enums/job.enums';
import type { ScheduleItem, ScheduleListView } from './dto/schedule.dto';

interface AppRow {
  id: string;
  jobId: string;
  seniorId: string;
  status: 'applied' | 'confirmed';
  appliedAt: Date | string;
  confirmedAt: Date | string | null;
}

interface JobRow {
  id: string;
  title: string;
  workType: JobWorkType;
  workDate: Date | string;
  startTime: string;
  endTime: string;
  wagePerDay: number;
  pickupRequired: boolean;
  siteAddress: string | null;
}

function toIso(v: Date | string): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

/** 날짜(시간 무시) → YYYY-MM-DD. */
function toDateString(v: Date | string): string {
  if (typeof v === 'string') return v.slice(0, 10);
  return v.toISOString().slice(0, 10);
}

/**
 * ScheduleService — GET /v3/me/applications (시니어 내 일정·신청 현황).
 * 본인(seniorId)의 활성 신청(applied/confirmed)만 조회한 뒤, 거기서 모은 jobId 로
 * job.findMany 1회 → 메모리 매핑(recommendations.service 의 조인 패턴과 동일, prisma 모킹 친화, N+1 금지).
 * 정렬은 job.workDate asc → startTime asc.
 */
@Injectable()
export class ScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  async listMine(seniorId: string): Promise<ScheduleListView> {
    const apps = (await this.prisma.application.findMany({
      where: { seniorId, status: { in: ['applied', 'confirmed'] } },
    })) as unknown as AppRow[];

    if (apps.length === 0) return { applications: [] };

    const jobIds = [...new Set(apps.map((a) => a.jobId))];
    const jobs = (await this.prisma.job.findMany({
      where: { id: { in: jobIds } },
    })) as unknown as JobRow[];
    const jobById = new Map(jobs.map((j) => [j.id, j]));

    const items: ScheduleItem[] = [];
    for (const a of apps) {
      const job = jobById.get(a.jobId);
      if (!job) continue; // 조인 누락(데이터 정합성) → 스킵
      items.push({
        applicationId: a.id,
        status: a.status,
        appliedAt: toIso(a.appliedAt),
        confirmedAt: a.confirmedAt ? toIso(a.confirmedAt) : null,
        job: {
          jobId: job.id,
          title: job.title,
          workType: job.workType,
          workDate: toDateString(job.workDate),
          startTime: job.startTime,
          endTime: job.endTime,
          wagePerDay: job.wagePerDay,
          pickupRequired: job.pickupRequired,
          siteAddress: job.siteAddress ?? null,
        },
      });
    }

    // 정렬: workDate asc → startTime asc (메모리 정렬, prisma 모킹 친화)
    items.sort((x, y) => {
      if (x.job.workDate !== y.job.workDate) {
        return x.job.workDate < y.job.workDate ? -1 : 1;
      }
      return x.job.startTime < y.job.startTime ? -1 : x.job.startTime > y.job.startTime ? 1 : 0;
    });

    return { applications: items };
  }
}
