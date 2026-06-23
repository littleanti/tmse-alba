import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { JobRow } from './dto/job-response.dto';
import type {
  JobIntensity,
  JobLoadWeight,
  JobPosture,
  JobStatus,
  JobWorkType,
} from './enums/job.enums';

/**
 * JobRepository (03_IMPL §M2.5) — Job 영속화 중 PostGIS geography 동기화를 책임진다.
 *
 * 실 DB 의 job.site_geog 는 geography(Point,4326) NOT NULL 이고 job.pickup_geog 는 nullable +
 * CHECK(pickup_required=false OR pickup_geog IS NOT NULL) 이다. Prisma 스키마는 geography 컬럼을
 * 매핑하지 않으므로(보조 lat/lng 만 매핑) typed `prisma.job.create` 로는 NOT NULL 을 만족시킬 수
 * 없다(P2011). 마이그레이션 주석대로 lat/lng → geography 동기화는 이 service/repo 레이어가 담당한다:
 *   site_geog   = ST_SetSRID(ST_MakePoint(site_lng, site_lat), 4326)::geography   (경도 먼저)
 *   pickup_geog = 동일(픽업 필요+좌표 있을 때만, 없으면 NULL → CHECK 만족)
 *
 * 단일 INSERT … RETURNING 으로 원자적으로 생성하고, 호출부가 기대하는 JobRow 전체를 돌려준다.
 * 모든 값은 Prisma.sql 파라미터로 바인딩하여 SQL 인젝션을 차단한다.
 */
@Injectable()
export class JobRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createWithGeog(input: {
    employerId: string;
    programId: string | null;
    title: string;
    workType: JobWorkType;
    intensity: JobIntensity;
    posture: JobPosture;
    loadWeight: JobLoadWeight;
    accessibilityTags: unknown;
    wagePerDay: number;
    workDate: Date;
    startTime: string;
    endTime: string;
    headcount: number;
    site: { lat: number; lng: number };
    siteAddress: string | null;
    pickupRequired: boolean;
    pickup: { lat: number; lng: number } | null;
    pickupAddress: string | null;
    recurrenceRule: unknown | null;
    sourceJobId: string | null;
    status: JobStatus;
  }): Promise<JobRow> {
    const siteGeog = Prisma.sql`ST_SetSRID(ST_MakePoint(${input.site.lng}, ${input.site.lat}), 4326)::geography`;
    // pickup_geog 는 픽업이 필요하고 좌표가 있을 때만 채운다(CHECK chk job_pickup_consistent 만족).
    const hasPickup = input.pickupRequired && input.pickup != null;
    const pickupGeog = hasPickup
      ? Prisma.sql`ST_SetSRID(ST_MakePoint(${input.pickup!.lng}, ${input.pickup!.lat}), 4326)::geography`
      : Prisma.sql`NULL`;
    const pickupLat = input.pickup?.lat ?? null;
    const pickupLng = input.pickup?.lng ?? null;
    const tags = JSON.stringify(input.accessibilityTags ?? []);
    const recurrence =
      input.recurrenceRule != null ? JSON.stringify(input.recurrenceRule) : null;

    const rows = await this.prisma.$queryRaw<JobRow[]>(Prisma.sql`
      INSERT INTO "job" (
        "employer_id", "program_id", "title", "work_type", "intensity", "posture", "load_weight",
        "accessibility_tags", "wage_per_day", "work_date", "start_time", "end_time", "headcount",
        "site_geog", "site_lat", "site_lng", "site_address",
        "pickup_required", "pickup_geog", "pickup_lat", "pickup_lng", "pickup_address",
        "recurrence_rule", "source_job_id", "status", "updated_at"
      ) VALUES (
        ${input.employerId}::uuid, ${input.programId}::uuid, ${input.title},
        ${input.workType}::"JobWorkType", ${input.intensity}::"JobIntensity",
        ${input.posture}::"JobPosture", ${input.loadWeight}::"JobLoadWeight",
        ${tags}::jsonb, ${input.wagePerDay}, ${input.workDate}::date, ${input.startTime}, ${input.endTime},
        ${input.headcount},
        ${siteGeog}, ${input.site.lat}, ${input.site.lng}, ${input.siteAddress},
        ${input.pickupRequired}, ${pickupGeog}, ${pickupLat}, ${pickupLng}, ${input.pickupAddress},
        ${recurrence}::jsonb, ${input.sourceJobId}::uuid, ${input.status}::"JobStatus", now()
      )
      RETURNING
        "id",
        "employer_id"        AS "employerId",
        "program_id"         AS "programId",
        "title",
        "work_type"          AS "workType",
        "intensity",
        "posture",
        "load_weight"        AS "loadWeight",
        "accessibility_tags" AS "accessibilityTags",
        "wage_per_day"       AS "wagePerDay",
        "work_date"          AS "workDate",
        "start_time"         AS "startTime",
        "end_time"           AS "endTime",
        "headcount",
        "site_lat"           AS "siteLat",
        "site_lng"           AS "siteLng",
        "site_address"       AS "siteAddress",
        "pickup_required"    AS "pickupRequired",
        "pickup_lat"         AS "pickupLat",
        "pickup_lng"         AS "pickupLng",
        "pickup_address"     AS "pickupAddress",
        "recurrence_rule"    AS "recurrenceRule",
        "source_job_id"      AS "sourceJobId",
        "status",
        "created_at"         AS "createdAt",
        "updated_at"         AS "updatedAt"
    `);
    return rows[0];
  }
}
