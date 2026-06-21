import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { TrustScoreRepository } from '../trust-score.repository';
import type { TrustScoreRow } from '../entities/trust-score.entity';
import type { TrustGrade } from '../enums/trust.enums';
import {
  computeTrustScore,
  ewma,
  gradeOf,
  movingAvg,
  TRUST_RULE_VERSION,
} from './trust-scoring';

/** 반복 노쇼 차단 임계(이 누적부터 정책상 일시 제한 부여). */
export const REPEATED_NO_SHOW_THRESHOLD = 3;
/** 정책상 일시 제한 기간(일). */
export const RESTRICTION_DAYS = 14;

/**
 * TrustService (03_IMPL §M7.4) — TrustScore upsert/조회 + 이벤트 증분 갱신.
 *
 * applyDelta: 카운터/평균을 변경 → computeTrustScore 재계산 → score/updated_at upsert → AuditEvent 기록.
 * 도메인 이벤트(work.completed/no_show/cancelled/boarding/review) 핸들러는 본 서비스의 메서드로
 * 매핑된다(trust.subscribers / M5 포트 어댑터). 점수식은 순수 함수(trust-scoring.ts)에 위임한다.
 */
@Injectable()
export class TrustService {
  private readonly logger = new Logger(TrustService.name);

  constructor(
    private readonly repo: TrustScoreRepository,
    private readonly audit: AuditService,
  ) {}

  /** 신뢰 점수 조회(없으면 null). */
  async getScore(userId: string): Promise<TrustScoreRow | null> {
    return this.repo.findByUser(userId);
  }

  /** 매칭/포트용 정규화 점수(0~1). 이력 없으면 중립 0.5(T14). */
  async getScoreValue(userId: string): Promise<number> {
    const t = await this.repo.findByUser(userId);
    return t?.score ?? 0.5;
  }

  /** 등급(표시/감사용). 이력 없으면 normal. */
  async getGrade(userId: string): Promise<TrustGrade> {
    const t = await this.repo.findByUser(userId);
    return gradeOf(t?.score ?? 0.5);
  }

  /** 정책상 일시 제한 활성 여부(하드필터). restriction_until > now. */
  async isRestricted(userId: string): Promise<boolean> {
    const t = await this.repo.findByUser(userId);
    return !!t?.restrictionUntil && t.restrictionUntil.getTime() > Date.now();
  }

  /**
   * 카운터/평균을 mutate 한 뒤 점수를 재계산해 upsert 한다(03_IMPL §M7.5.2).
   * 이력 없으면 기본 행에서 시작한다. AuditEvent('trust.updated') 로 갱신 사실을 기록한다.
   */
  async applyDelta(
    userId: string,
    reason: string,
    mutate: (s: TrustScoreRow) => void,
  ): Promise<TrustScoreRow> {
    const current = (await this.repo.findByUser(userId)) ?? TrustScoreRepository.initialRow(userId);
    const next: TrustScoreRow = { ...current };
    mutate(next);

    // 반복 노쇼 임계 초과 시 정책상 일시 제한 부여(하드 블록 보조).
    if (next.noShowCount >= REPEATED_NO_SHOW_THRESHOLD) {
      next.restrictionUntil = new Date(Date.now() + RESTRICTION_DAYS * 24 * 3600 * 1000);
    }

    next.score = computeTrustScore({
      completedJobs: next.completedJobs,
      attendanceConfidenceAvg: next.attendanceConfidenceAvg,
      cancellationCount: next.cancellationCount,
      lateCancellationCount: next.lateCancellationCount,
      noShowCount: next.noShowCount,
      mobilitySuccessAvg: next.mobilitySuccessAvg,
      peerRatingAvg: next.peerRatingAvg,
      peerRatingCount: next.peerRatingCount,
    });
    next.ruleVersion = TRUST_RULE_VERSION;

    const saved = await this.repo.upsert(next);
    await this.audit.record(
      'trust.updated',
      'TrustScore',
      userId,
      {
        reason,
        score: saved.score,
        grade: gradeOf(saved.score),
        completedJobs: saved.completedJobs,
        noShowCount: saved.noShowCount,
        ruleVersion: saved.ruleVersion,
      },
      userId,
    );
    return saved;
  }

  // ── 이벤트 핸들러(03_IMPL §M7.5.2) ───────────────────────────────────────

  /** work.completed (M5 verified). 완료 +1, 출근확인률 EWMA 갱신. */
  async onWorkCompleted(userId: string, verificationScore: number): Promise<TrustScoreRow> {
    return this.applyDelta(userId, 'work.completed', (s) => {
      s.completedJobs += 1;
      s.attendanceConfidenceAvg = ewma(s.attendanceConfidenceAvg, clamp01(verificationScore));
    });
  }

  /** attendance.no_show. 노쇼 +1(취소 패턴 점수 하락 → score 하향). */
  async onNoShow(userId: string): Promise<TrustScoreRow> {
    return this.applyDelta(userId, 'attendance.no_show', (s) => {
      s.noShowCount += 1;
    });
  }

  /** application.cancelled. 취소 +1, 24h 이내면 임박취소 +1. */
  async onCancelled(userId: string, hoursToStart: number): Promise<TrustScoreRow> {
    return this.applyDelta(userId, 'application.cancelled', (s) => {
      s.cancellationCount += 1;
      if (hoursToStart < 24) s.lateCancellationCount += 1;
    });
  }

  /** mobility.boarding.result. 통근 성공률 EWMA(성공=1, 실패=0). */
  async onBoarding(userId: string, success: boolean): Promise<TrustScoreRow> {
    return this.applyDelta(userId, 'mobility.boarding.result', (s) => {
      s.mobilitySuccessAvg = ewma(s.mobilitySuccessAvg, success ? 1 : 0);
    });
  }

  /** review.submitted. 상호평가 이동평균 + 표본수 증가. */
  async onReview(userId: string, rating: number): Promise<TrustScoreRow> {
    return this.applyDelta(userId, 'review.submitted', (s) => {
      s.peerRatingAvg = movingAvg(s.peerRatingAvg, s.peerRatingCount, rating);
      s.peerRatingCount += 1;
    });
  }
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}
