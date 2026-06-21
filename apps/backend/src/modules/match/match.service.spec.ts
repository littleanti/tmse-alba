import { UnprocessableEntityException } from '@nestjs/common';
import { MatchService } from './match.service';
import { CandidateRepository } from './candidate.repository';
import { HardFilterService } from './scoring/hard-filter.service';
import { ScoringService } from './scoring/scoring.service';
import { StubTrustAdapter } from './adapters/stub-trust.adapter';
import { StubWelfareAdapter } from './adapters/stub-welfare.adapter';
import { SimpleMobilityEstimateAdapter } from './adapters/simple-mobility-estimate.adapter';
import type { JobView } from './scoring/job-view';

const SENIOR = 'senior-1';
const HOME = { homeLat: 36.1, homeLng: 127.5, avoidWorkTypes: [], mobilityPreference: 'pickup_ok' };

function jobView(over: Partial<JobView> = {}): JobView {
  return {
    jobId: 'j1',
    workType: 'harvest',
    wagePerDay: 90000,
    workDate: '2026-06-18',
    startTime: '07:00',
    endTime: '12:00',
    headcount: 3,
    pickupRequired: false,
    workIntensity: 'low',
    siteLat: 36.12,
    siteLng: 127.52,
    distanceM: 3000,
    ...over,
  };
}

/** MatchService 를 실제 HardFilter/Scoring + 스텁 포트로 조립(부분 통합). */
function makeService(opts: {
  profile?: typeof HOME | null;
  pool: JobView[];
  intentSlots?: Record<string, unknown> | null;
}) {
  const created: Record<string, unknown>[] = [];
  let recoSeq = 1;
  const prisma = {
    seniorProfile: {
      findUnique: jest.fn(async () => (opts.profile === undefined ? HOME : opts.profile)),
    },
    voiceIntent: {
      findUnique: jest.fn(async () =>
        opts.intentSlots === undefined ? null : { extractedSlotsJson: opts.intentSlots },
      ),
    },
    matchRecommendation: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `reco-${recoSeq++}`, ...data };
        created.push(row);
        return row;
      }),
    },
  };
  const audit = { record: jest.fn(async () => undefined) };
  const candidates = { findCandidates: jest.fn(async () => opts.pool) } as unknown as CandidateRepository;
  const hardFilter = new HardFilterService(
    new StubTrustAdapter(),
    new StubWelfareAdapter(),
    new SimpleMobilityEstimateAdapter(),
  );
  const scoring = new ScoringService();
  const service = new MatchService(
    prisma as never,
    audit as never,
    candidates,
    hardFilter,
    scoring,
  );
  return { service, prisma, audit, created };
}

describe('MatchService.autoSearch (M4 §4.1/§5)', () => {
  it('후보 산출 → 점수화 → MatchRecommendation(shown) 영속 + KPI shownAt/elapsedMs', async () => {
    const env = makeService({ pool: [jobView()] });
    const r = await env.service.autoSearch(SENIOR, { limit: 2 });
    expect(r.recommendations).toHaveLength(1);
    expect(r.recommendations[0].rank).toBe(1);
    expect(r.shownAt).toBeInstanceOf(Date);
    expect(r.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(env.created).toHaveLength(1);
    expect(env.created[0]).toMatchObject({ status: 'shown', seniorId: SENIOR, rank: 1 });
    expect(env.audit.record).toHaveBeenCalledWith(
      'match.candidates_shown',
      'MatchRecommendation',
      null,
      expect.objectContaining({ candidateCount: 1 }),
      SENIOR,
    );
  });

  it('T12: 적격 다수 + limit=2 → 2건만 영속(rank 1·2, 점수 내림차순)', async () => {
    const pool = Array.from({ length: 6 }, (_, i) =>
      jobView({ jobId: `j${i}`, distanceM: 1000 + i * 1000 }),
    );
    const env = makeService({ pool });
    const r = await env.service.autoSearch(SENIOR, { limit: 2 });
    expect(r.recommendations).toHaveLength(2);
    expect(r.recommendations[0].rank).toBe(1);
    expect(r.recommendations[1].rank).toBe(2);
    expect(r.recommendations[0].score).toBeGreaterThanOrEqual(r.recommendations[1].score);
    // 가까운(거리 작은) 후보가 distance_score 우위로 rank1
    expect(r.recommendations[0].jobId).toBe('j0');
  });

  it('빈 후보 풀 → 빈 추천(200 대응)', async () => {
    const env = makeService({ pool: [] });
    const r = await env.service.autoSearch(SENIOR, {});
    expect(r.recommendations).toEqual([]);
    expect(env.created).toHaveLength(0);
  });

  it('프로필 자택 좌표 없음 → 422', async () => {
    const env = makeService({ profile: null, pool: [] });
    await expect(env.service.autoSearch(SENIOR, {})).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
  });

  it('voice_intent_id 미존재 → 422', async () => {
    const env = makeService({ pool: [], intentSlots: undefined });
    await expect(
      env.service.autoSearch(SENIOR, { voice_intent_id: '00000000-0000-0000-0000-000000000000' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});
