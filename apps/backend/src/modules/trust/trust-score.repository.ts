import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TRUST_RULE_VERSION } from './application/trust-scoring';
import type { TrustScoreRow } from './entities/trust-score.entity';

/**
 * TrustScoreRepository (03_IMPL §M7.4) — TrustScore upsert/조회.
 *
 * DB(trust_score) 가 우선이며, DB 가 없거나 조회/쓰기 실패 시 프로세스 메모리 스토어로 폴백한다
 * (00_BUILD_CONTEXT §5: DB 없는 환경에서 결정적 동작 보장). 어느 경로든 동일한 도메인 의미를 유지한다.
 * 점수 캐시(score)는 TrustService 가 computeTrustScore 로 갱신해 전달한다.
 */
@Injectable()
export class TrustScoreRepository {
  private readonly logger = new Logger(TrustScoreRepository.name);
  /** DB 없음/실패 시 폴백 메모리 스토어(프로세스 단일 인스턴스). */
  private readonly mem = new Map<string, TrustScoreRow>();

  constructor(private readonly prisma: PrismaService) {}

  /** 사용자 신뢰 점수 조회(없으면 null). DB → 메모리 폴백. */
  async findByUser(userId: string): Promise<TrustScoreRow | null> {
    try {
      const row = await this.prisma.trustScore.findUnique({ where: { userId } });
      if (row) return toRow(row);
    } catch (err) {
      this.logger.debug(
        `trust_score DB 조회 실패(메모리 폴백): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return this.mem.get(userId) ?? null;
  }

  /** 신뢰 점수 upsert(전체 행 저장). DB 성공/실패 무관하게 메모리도 갱신해 일관성 보장. */
  async upsert(row: TrustScoreRow): Promise<TrustScoreRow> {
    const next: TrustScoreRow = { ...row, updatedAt: new Date() };
    this.mem.set(row.userId, next);
    try {
      const data = {
        completedJobs: row.completedJobs,
        noShowCount: row.noShowCount,
        cancellationCount: row.cancellationCount,
        lateCancellationCount: row.lateCancellationCount,
        attendanceConfidenceAvg: row.attendanceConfidenceAvg,
        mobilitySuccessAvg: row.mobilitySuccessAvg,
        peerRatingAvg: row.peerRatingAvg,
        peerRatingCount: row.peerRatingCount,
        score: row.score,
        restrictionUntil: row.restrictionUntil,
        ruleVersion: row.ruleVersion,
      };
      await this.prisma.trustScore.upsert({
        where: { userId: row.userId },
        create: { userId: row.userId, ...data },
        update: data,
      });
    } catch (err) {
      this.logger.debug(
        `trust_score DB upsert 실패(메모리 유지): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return next;
  }

  /** 신규 사용자의 기본 신뢰 점수 행(완료 0, 평균 중립, 평점 없음 → score≈0.5). */
  static initialRow(userId: string): TrustScoreRow {
    return {
      userId,
      completedJobs: 0,
      noShowCount: 0,
      cancellationCount: 0,
      lateCancellationCount: 0,
      attendanceConfidenceAvg: 0,
      mobilitySuccessAvg: 0,
      peerRatingAvg: null,
      peerRatingCount: 0,
      score: 0.5,
      restrictionUntil: null,
      ruleVersion: TRUST_RULE_VERSION,
      updatedAt: new Date(),
    };
  }
}

function num(v: unknown): number {
  return typeof v === 'number' ? v : Number(v);
}

function toRow(r: {
  userId: string;
  completedJobs: number;
  noShowCount: number;
  cancellationCount: number;
  lateCancellationCount: number;
  attendanceConfidenceAvg: unknown;
  mobilitySuccessAvg: unknown;
  peerRatingAvg: unknown;
  peerRatingCount: number;
  score: unknown;
  restrictionUntil: Date | null;
  ruleVersion: string;
  updatedAt: Date;
}): TrustScoreRow {
  return {
    userId: r.userId,
    completedJobs: r.completedJobs,
    noShowCount: r.noShowCount,
    cancellationCount: r.cancellationCount,
    lateCancellationCount: r.lateCancellationCount,
    attendanceConfidenceAvg: num(r.attendanceConfidenceAvg),
    mobilitySuccessAvg: num(r.mobilitySuccessAvg),
    peerRatingAvg: r.peerRatingAvg == null ? null : num(r.peerRatingAvg),
    peerRatingCount: r.peerRatingCount,
    score: num(r.score),
    restrictionUntil: r.restrictionUntil,
    ruleVersion: r.ruleVersion,
    updatedAt: r.updatedAt,
  };
}
