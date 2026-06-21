import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { haversine } from '../job/job.geo';
import type { JobView } from './scoring/job-view';
import type { ResolvedCriteria } from './scoring/criteria-resolver';
import {
  hasCapacity,
  isAvoidedWorkType,
  timeRangesOverlap,
  withinDistance,
} from './scoring/hard-filter.logic';
import type { JobIntensity, JobWorkType } from '../job/enums/job.enums';

interface JobRowLite {
  id: string;
  workType: JobWorkType;
  wagePerDay: number;
  workDate: Date | string;
  startTime: string;
  endTime: string;
  headcount: number;
  pickupRequired: boolean;
  intensity: JobIntensity;
  siteLat: number;
  siteLng: number;
  status: string;
}

interface ActiveApplicationRow {
  jobId: string;
  status: string;
  job: { workDate: Date | string; startTime: string; endTime: string };
}

interface ConfirmedCountRow {
  jobId: string;
  _count: { _all: number };
}

const POOL_LIMIT = 50; // 점수화 후보 풀(03_IMPL §M4.6 LIMIT 50)

function toDateString(v: Date | string): string {
  return typeof v === 'string' ? v.slice(0, 10) : v.toISOString().slice(0, 10);
}

/**
 * CandidateRepository (03_IMPL §M4.6) — 1차 후보 SQL 의 DB-없는 환경 대응 구현.
 *
 * 실 DB 에서는 §M4.6 의 단일 SELECT(ST_DWithin·tsrange·정원 서브쿼리)로 처리하지만,
 * 이 환경(PostGIS 없음)에서는 Prisma 의 mockable 메서드로 행을 읽어 와 순수 함수
 * (hard-filter.logic)로 거리/시간충돌/작업회피/정원을 후처리한다. 거리는 haversine.
 *
 * 모든 분기가 Prisma 모킹으로 단위 테스트 가능하다.
 */
@Injectable()
export class CandidateRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 1차 후보 산출(거리/시간충돌/작업회피/정원/상태/날짜 컷) → JobView[](distanceM 부착, 거리 오름차순).
   * @param home 시니어 자택 좌표
   */
  async findCandidates(
    seniorId: string,
    home: { lat: number; lng: number },
    criteria: ResolvedCriteria,
  ): Promise<JobView[]> {
    // (1) 같은 날짜·모집 가능 상태 공고
    const jobs = (await this.prisma.job.findMany({
      where: { status: { in: ['open', 'matching'] }, workDate: new Date(criteria.workDate) },
    })) as unknown as JobRowLite[];

    if (jobs.length === 0) return [];

    // (2) 시니어의 같은 날 활성 신청(시간 충돌 판정용)
    const activeApps = (await this.prisma.application.findMany({
      where: { seniorId, status: { in: ['applied', 'confirmed'] } },
      include: { job: true },
    })) as unknown as ActiveApplicationRow[];
    const sameDayBusy = activeApps.filter(
      (a) => toDateString(a.job.workDate) === criteria.workDate,
    );

    // (3) 공고별 confirmed 인원(정원 여석 판정용)
    const confirmedRows = (await this.prisma.application.groupBy({
      by: ['jobId'],
      where: { jobId: { in: jobs.map((j) => j.id) }, status: 'confirmed' },
      _count: { _all: true },
    })) as unknown as ConfirmedCountRow[];
    const confirmedByJob = new Map<string, number>();
    for (const r of confirmedRows) confirmedByJob.set(r.jobId, r._count._all);

    const out: JobView[] = [];
    for (const j of jobs) {
      // (b) 작업 회피
      if (isAvoidedWorkType(j.workType, criteria.avoidWorkTypes)) continue;
      // 선호 작업 좁히기(요청 work_types 가 있으면 그 안에 있어야 함)
      if (criteria.workTypes.length > 0 && !criteria.workTypes.includes(j.workType)) continue;
      // (a) 거리 컷(ST_DWithin 대응)
      const distanceM = Math.round(
        haversine(home, { lat: j.siteLat, lng: j.siteLng }),
      );
      if (!withinDistance(distanceM, criteria.maxDistanceM)) continue;
      // (c) 시간 충돌(tsrange && 대응)
      const conflict = sameDayBusy.some((a) =>
        timeRangesOverlap(j.startTime, j.endTime, a.job.startTime, a.job.endTime),
      );
      if (conflict) continue;
      // (d) 정원 여석
      if (!hasCapacity(confirmedByJob.get(j.id) ?? 0, j.headcount)) continue;

      out.push({
        jobId: j.id,
        workType: j.workType,
        wagePerDay: j.wagePerDay,
        workDate: toDateString(j.workDate),
        startTime: j.startTime,
        endTime: j.endTime,
        headcount: j.headcount,
        pickupRequired: j.pickupRequired,
        workIntensity: j.intensity,
        siteLat: j.siteLat,
        siteLng: j.siteLng,
        payoutDay: toDateString(j.workDate),
        distanceM,
      });
    }

    out.sort((a, b) => a.distanceM - b.distanceM);
    return out.slice(0, POOL_LIMIT);
  }
}
