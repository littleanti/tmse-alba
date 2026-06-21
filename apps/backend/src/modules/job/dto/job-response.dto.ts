import type {
  JobIntensity,
  JobLoadWeight,
  JobPosture,
  JobStatus,
  JobWorkType,
} from '../enums/job.enums';

/** Job 엔티티(영속화 모델) 의 서비스 내부 표현. Prisma row 와 동일 형태. */
export interface JobRow {
  id: string;
  employerId: string;
  programId: string | null;
  title: string;
  workType: JobWorkType;
  intensity: JobIntensity;
  posture: JobPosture;
  loadWeight: JobLoadWeight;
  accessibilityTags: unknown;
  wagePerDay: number;
  workDate: Date | string;
  startTime: string;
  endTime: string;
  headcount: number;
  siteLat: number;
  siteLng: number;
  siteAddress: string | null;
  pickupRequired: boolean;
  pickupLat: number | null;
  pickupLng: number | null;
  pickupAddress: string | null;
  recurrenceRule: unknown;
  sourceJobId: string | null;
  status: JobStatus;
  createdAt: Date | string;
  updatedAt: Date | string;
}

interface CoordOut {
  lat: number;
  lng: number;
  address: string | null;
}

/** GET/POST 응답 직렬화 (03_IMPL §M2.3.1 응답 스키마). */
export class JobResponseDto {
  id!: string;
  employerId!: string;
  programId!: string | null;
  title!: string;
  workType!: JobWorkType;
  intensity!: JobIntensity;
  posture!: JobPosture;
  loadWeight!: JobLoadWeight;
  accessibilityTags!: string[];
  wagePerDay!: number;
  workDate!: string;
  startTime!: string;
  endTime!: string;
  headcount!: number;
  site!: CoordOut;
  pickupRequired!: boolean;
  pickup!: CoordOut | null;
  recurrenceRule!: Record<string, unknown> | null;
  sourceJobId!: string | null;
  status!: JobStatus;
  createdAt!: string;
  updatedAt!: string;
  /** M4 데이터가 있을 때만 채워지는 집계(없으면 0 디그레이드). */
  recommendationCount!: number;
  confirmedCount!: number;

  static from(
    row: JobRow,
    aggregates: { recommendationCount?: number; confirmedCount?: number } = {},
  ): JobResponseDto {
    const dto = new JobResponseDto();
    dto.id = row.id;
    dto.employerId = row.employerId;
    dto.programId = row.programId ?? null;
    dto.title = row.title;
    dto.workType = row.workType;
    dto.intensity = row.intensity;
    dto.posture = row.posture;
    dto.loadWeight = row.loadWeight;
    dto.accessibilityTags = Array.isArray(row.accessibilityTags)
      ? (row.accessibilityTags as string[])
      : [];
    dto.wagePerDay = row.wagePerDay;
    dto.workDate = toDateString(row.workDate);
    dto.startTime = row.startTime;
    dto.endTime = row.endTime;
    dto.headcount = row.headcount;
    dto.site = { lat: row.siteLat, lng: row.siteLng, address: row.siteAddress ?? null };
    dto.pickupRequired = row.pickupRequired;
    dto.pickup =
      row.pickupLat != null && row.pickupLng != null
        ? { lat: row.pickupLat, lng: row.pickupLng, address: row.pickupAddress ?? null }
        : null;
    dto.recurrenceRule = (row.recurrenceRule as Record<string, unknown> | null) ?? null;
    dto.sourceJobId = row.sourceJobId ?? null;
    dto.status = row.status;
    dto.createdAt = toIso(row.createdAt);
    dto.updatedAt = toIso(row.updatedAt);
    dto.recommendationCount = aggregates.recommendationCount ?? 0;
    dto.confirmedCount = aggregates.confirmedCount ?? 0;
    return dto;
  }
}

function toIso(v: Date | string): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

/** 날짜(시간 무시) → YYYY-MM-DD. */
function toDateString(v: Date | string): string {
  if (typeof v === 'string') return v.slice(0, 10);
  return v.toISOString().slice(0, 10);
}
