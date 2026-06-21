/**
 * TrustScore 도메인 타입 (03_IMPL §M7.2). Prisma Decimal/Date 를 number/Date 로 정규화한 뷰.
 * 서비스/순수함수가 Prisma client 의 Decimal 타입에 직접 의존하지 않도록 한다.
 */
export interface TrustScoreRow {
  userId: string;
  completedJobs: number;
  noShowCount: number;
  cancellationCount: number;
  lateCancellationCount: number;
  attendanceConfidenceAvg: number; // 0~1
  mobilitySuccessAvg: number; // 0~1
  peerRatingAvg: number | null; // 1~5, null=이력 없음
  peerRatingCount: number;
  score: number; // 0~1
  restrictionUntil: Date | null;
  ruleVersion: string;
  updatedAt: Date;
}
