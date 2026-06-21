import { TrustService } from '../application/trust.service';
import { RiskService } from '../application/risk.service';
import { RiskActionService } from '../application/risk-action.service';
import { SafetyService } from '../application/safety.service';
import { TrustScoreRepository } from '../trust-score.repository';
import { RiskSignalRepository } from '../risk-signal.repository';
import { TrustPortImpl } from './trust.port.impl';
import { WelfarePortImpl } from './welfare.port.impl';
import { HardFilterService } from '../../match/scoring/hard-filter.service';
import { ScoringService } from '../../match/scoring/scoring.service';
import type { JobView } from '../../match/scoring/job-view';
import type { MobilityEstimatePort } from '../../match/ports/mobility-estimate.port';
import type { AuditService } from '../../audit/audit.service';
import type { NotificationPort } from '../../match/ports/notification.port';
import type { FamilyNotifyPort } from '../ports/family-notify.port';
import type { AltSearchPort } from '../ports/alt-search.port';
import type { PayoutHoldPort } from '../ports/payout-hold.port';
import type { WelfarePort as M6WelfarePort } from '../../welfare/ports/welfare.port';

/**
 * M7 실구현 → M4 Match 주입 통합 테스트 (03_IMPL §M7.8 T4·T5·T8·T14).
 *
 * 실제 HardFilterService/ScoringService(M4 본문 비수정)에 TrustPortImpl/WelfarePortImpl 를 주입해:
 * - severity=block(정책 제한/repeated_no_show) 후보가 매칭에서 제외되는지(하드필터),
 * - 점수형(trust_score) 차이가 순위에만 반영되는지(rank_down vs block 구분),
 * - 신뢰 점수 미존재 시 중립 0.5 로 동작하는지(T14)를 검증한다.
 */
function makeM7() {
  const noDbPrisma = (entity: string) =>
    ({
      [entity]: new Proxy(
        {},
        {
          get: () => async () => {
            throw new Error('no DB');
          },
        },
      ),
    }) as any;

  const trustRepo = new TrustScoreRepository(noDbPrisma('trustScore'));
  const riskRepo = new RiskSignalRepository(noDbPrisma('riskSignal'));
  const audit = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
  const notify = { notify: jest.fn().mockResolvedValue(undefined) } as unknown as NotificationPort;
  const family = {
    getConsent: jest.fn().mockResolvedValue({ consented: false, recipients: [] }),
    notify: jest.fn(),
  } as unknown as FamilyNotifyPort;
  const alt = { searchAlternates: jest.fn().mockResolvedValue(undefined) } as unknown as AltSearchPort;
  const hold = { hold: jest.fn().mockResolvedValue(undefined) } as unknown as PayoutHoldPort;

  const trust = new TrustService(trustRepo, audit);
  const actions = new RiskActionService(audit, notify, family, alt, hold);
  const risk = new RiskService(riskRepo, actions);
  const safety = new SafetyService(risk);

  // M6 복지 평가는 항상 safe(중립 안전)로 모킹 — 본 테스트는 신뢰/위험 경로에 집중.
  const m6Welfare = {
    evaluate: jest.fn().mockResolvedValue({
      year: 2026,
      ruleKey: 'welfare_income_limit',
      ruleVersion: 1,
      cumulativeIncome: 0,
      threshold: 1000,
      level: 'safe',
      easyMessage: '',
      disclaimer: '',
    }),
  } as unknown as M6WelfarePort;

  const trustPort = new TrustPortImpl(trust, risk);
  const welfarePort = new WelfarePortImpl(m6Welfare, risk, safety);

  // reachable 항상 true(통근은 차단 변수에서 제외).
  const mobilityPort: MobilityEstimatePort = {
    estimate: async (i) => ({ distanceM: i.siteLat * 0, reachable: true }),
  };

  const hardFilter = new HardFilterService(trustPort, welfarePort, mobilityPort);
  const scoring = new ScoringService();
  return { trust, risk, trustPort, welfarePort, hardFilter, scoring };
}

function jobView(jobId: string): JobView {
  return {
    jobId,
    workType: 'farming' as JobView['workType'],
    wagePerDay: 100000,
    workDate: '2026-07-01',
    startTime: '09:00',
    endTime: '15:00',
    headcount: 2,
    pickupRequired: false,
    workIntensity: 'light' as JobView['workIntensity'],
    siteLat: 36.0,
    siteLng: 127.0,
    distanceM: 2000,
  };
}

const home = { lat: 36.0, lng: 127.0 };
const ctx = { timeWindow: 'any' as const, preferredWorkTypes: [], avoidWorkTypes: [] };

describe('M7 → M4 Match 통합', () => {
  it('T14: TrustScore 미존재 → trust_score=0.5, 하드필터 통과', async () => {
    const { trustPort, hardFilter } = makeM7();
    expect((await trustPort.getSnapshot('new-user')).score).toBe(0.5);
    const out = await hardFilter.filter('new-user', home, [jobView('j-1')]);
    expect(out.length).toBe(1);
    expect(out[0]._trust.score).toBe(0.5);
  });

  it('T4: 정책상 일시 제한(반복 노쇼) → isMatchBlocked → 후보 전면 제외', async () => {
    const { trust, hardFilter } = makeM7();
    await trust.onNoShow('u-block');
    await trust.onNoShow('u-block');
    await trust.onNoShow('u-block'); // 3회 → restriction_until 설정
    const out = await hardFilter.filter('u-block', home, [jobView('j-1'), jobView('j-2')]);
    expect(out).toEqual([]); // 신뢰 제한 → 전면 차단
  });

  it('T5: repeated_no_show block 신호 → isRestricted → 후보 제외', async () => {
    const { risk, hardFilter } = makeM7();
    await risk.raise({ userId: 'u-rep', jobId: null, reason: 'repeated_no_show' });
    const out = await hardFilter.filter('u-rep', home, [jobView('j-1')]);
    expect(out).toEqual([]);
  });

  it('T8: 신뢰 점수 차이가 순위(점수)에만 반영 — block 아님(구분)', async () => {
    const { trust, hardFilter, scoring } = makeM7();
    // 고신뢰 사용자: 완료 다수 + 출근/통근률 높음.
    for (let i = 0; i < 8; i++) await trust.onWorkCompleted('u-high', 0.98);
    await trust.onBoarding('u-high', true);
    // 저신뢰 사용자: late_cancellation 다수(점수 하락, 단 block 아님 = warn).
    for (let i = 0; i < 4; i++) await trust.onCancelled('u-low', 5);

    const jobs = [jobView('j-1')];
    const hi = await hardFilter.filter('u-high', home, jobs);
    const lo = await hardFilter.filter('u-low', home, jobs);
    // 둘 다 하드필터 통과(점수형은 제외 아님).
    expect(hi.length).toBe(1);
    expect(lo.length).toBe(1);

    const hiScore = scoring.scoreAndRank(hi, ctx, 3)[0].breakdown.trust_score;
    const loScore = scoring.scoreAndRank(lo, ctx, 3)[0].breakdown.trust_score;
    expect(hiScore).toBeGreaterThan(loScore); // 신뢰 점수 순위 반영
  });

  it('WelfarePortImpl: 복지 safe + 작업 light → safetyScore 높고 미차단', async () => {
    const { welfarePort } = makeM7();
    const snap = await welfarePort.getSnapshot('u-w', jobView('j-1'));
    expect(snap.isBlocked).toBe(false);
    expect(snap.safetyScore).toBeGreaterThan(0.8);
  });
});
