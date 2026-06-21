import { compareCandidates, rankCandidates, type UnrankedCandidate } from './ranking';
import type { ScoreBreakdown } from './scoring';

function bd(over: Partial<ScoreBreakdown> = {}): ScoreBreakdown {
  return {
    distance_score: 0.5,
    work_fit_score: 0.6,
    mobility_success_score: 0.5,
    schedule_fit_score: 0.8,
    trust_score: 0.7,
    welfare_safety_score: 0.65,
    ...over,
  };
}

function cand(over: Partial<UnrankedCandidate> = {}): UnrankedCandidate {
  return { jobId: 'j', score: 0.5, breakdown: bd(), distanceM: 1000, ...over };
}

describe('ranking (M4 §5/§7, 순수 함수)', () => {
  describe('rankCandidates 상위 컷 (T12)', () => {
    it('적격 10건 + limit=2 → 2건, rank 1·2, 점수 내림차순', () => {
      const pool = Array.from({ length: 10 }, (_, i) =>
        cand({ jobId: `job-${i}`, score: i / 10 }),
      );
      const out = rankCandidates(pool, 2);
      expect(out).toHaveLength(2);
      expect(out[0].rank).toBe(1);
      expect(out[1].rank).toBe(2);
      expect(out[0].score).toBeGreaterThanOrEqual(out[1].score);
      expect(out[0].score).toBe(0.9);
    });

    it('limit 가 MAX(3) 를 넘어도 3건으로 컷', () => {
      const pool = Array.from({ length: 10 }, (_, i) => cand({ jobId: `j${i}`, score: i }));
      expect(rankCandidates(pool, 5)).toHaveLength(3);
    });

    it('빈 풀 → 빈 결과', () => {
      expect(rankCandidates([], 2)).toEqual([]);
    });

    it('입력 배열을 변형하지 않는다', () => {
      const pool = [cand({ jobId: 'a', score: 0.1 }), cand({ jobId: 'b', score: 0.9 })];
      const snapshot = pool.map((c) => c.jobId);
      rankCandidates(pool, 2);
      expect(pool.map((c) => c.jobId)).toEqual(snapshot);
    });
  });

  describe('타이브레이크 distance→trust→jobId', () => {
    it('동점이면 distance_score 큰 후보가 먼저', () => {
      const a = cand({ jobId: 'a', score: 0.5, breakdown: bd({ distance_score: 0.3 }) });
      const b = cand({ jobId: 'b', score: 0.5, breakdown: bd({ distance_score: 0.9 }) });
      const out = rankCandidates([a, b], 2);
      expect(out[0].jobId).toBe('b');
    });

    it('score·distance 동점이면 trust_score 큰 후보가 먼저', () => {
      const a = cand({
        jobId: 'a',
        score: 0.5,
        breakdown: bd({ distance_score: 0.5, trust_score: 0.4 }),
      });
      const b = cand({
        jobId: 'b',
        score: 0.5,
        breakdown: bd({ distance_score: 0.5, trust_score: 0.9 }),
      });
      const out = rankCandidates([a, b], 2);
      expect(out[0].jobId).toBe('b');
    });

    it('전부 동점이면 jobId 사전순(결정적)', () => {
      const a = cand({ jobId: 'bbb', score: 0.5 });
      const b = cand({ jobId: 'aaa', score: 0.5 });
      const out = rankCandidates([a, b], 2);
      expect(out[0].jobId).toBe('aaa');
      expect(out[1].jobId).toBe('bbb');
    });

    it('compareCandidates 는 안정적 정렬키를 제공한다', () => {
      const a = cand({ jobId: 'a', score: 0.9 });
      const b = cand({ jobId: 'b', score: 0.1 });
      expect(compareCandidates(a, b)).toBeLessThan(0);
      expect(compareCandidates(b, a)).toBeGreaterThan(0);
    });
  });
});
