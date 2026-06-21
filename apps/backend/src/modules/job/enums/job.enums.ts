/**
 * Job 도메인 enum 상수 (03_IMPL §M2.2).
 * Prisma 생성 enum 과 값이 일치한다. DTO/서비스/순수함수가 Prisma client 에
 * 직접 의존하지 않도록 본 파일의 리터럴 유니온을 단일 진실원천으로 사용한다.
 */

export const JOB_WORK_TYPES = [
  'harvest',
  'sorting',
  'cleaning',
  'dishwashing',
  'packing',
  'etc',
] as const;
export type JobWorkType = (typeof JOB_WORK_TYPES)[number];

export const JOB_INTENSITIES = ['low', 'medium', 'high'] as const;
export type JobIntensity = (typeof JOB_INTENSITIES)[number];

export const JOB_POSTURES = ['sitting', 'standing', 'mixed', 'bending'] as const;
export type JobPosture = (typeof JOB_POSTURES)[number];

export const JOB_LOAD_WEIGHTS = ['none', 'light', 'medium', 'heavy'] as const;
export type JobLoadWeight = (typeof JOB_LOAD_WEIGHTS)[number];

export const JOB_STATUSES = ['open', 'matching', 'filled', 'done', 'cancelled'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** 상태 전이를 요청하는 주체(가드 일원화 진입점에서 사용). */
export type TransitionBy = 'match' | 'payout' | 'employer' | 'system';
