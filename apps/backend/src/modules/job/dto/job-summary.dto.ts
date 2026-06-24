import type { JobStatus, JobWorkType } from '../enums/job.enums';

/**
 * GET /v3/jobs/mine 의 공고 요약 항목 (구인자 목록 내비게이션, 03_IMPL §M2.3.4).
 * 상세(JobResponseDto)보다 가벼운 목록용 투영. PII 는 포함하지 않는다.
 */
export class JobSummaryDto {
  id!: string;
  title!: string;
  workType!: JobWorkType;
  /** YYYY-MM-DD */
  workDate!: string;
  /** HH:mm */
  startTime!: string;
  /** HH:mm */
  endTime!: string;
  status!: JobStatus;
  headcount!: number;
  /** applications.status === 'confirmed' 카운트(없으면 0). */
  confirmedCount!: number;
  /** applications.status === 'applied' 카운트(없으면 0). */
  appliedCount!: number;
}
