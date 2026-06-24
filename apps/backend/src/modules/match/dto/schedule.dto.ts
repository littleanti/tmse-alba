import type { JobWorkType } from '../../job/enums/job.enums';

/**
 * GET /v3/me/applications 응답 항목 (시니어 내 일정·신청 현황).
 * 본인(actor.id)의 활성 신청(applied/confirmed)만, job 조인 1회로 채운다(N+1 금지).
 */
export interface ScheduleJob {
  jobId: string;
  title: string;
  workType: JobWorkType;
  /** YYYY-MM-DD */
  workDate: string;
  /** HH:mm */
  startTime: string;
  /** HH:mm */
  endTime: string;
  wagePerDay: number;
  pickupRequired: boolean;
  siteAddress: string | null;
}

export interface ScheduleItem {
  applicationId: string;
  status: 'applied' | 'confirmed';
  /** ISO */
  appliedAt: string;
  /** ISO, status=confirmed 일 때만 채워짐 */
  confirmedAt: string | null;
  job: ScheduleJob;
}

export interface ScheduleListView {
  applications: ScheduleItem[];
}
