import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { MobilityService, composePickupTime } from './mobility.service';
import { BoardingTokenService } from './boarding-token.service';
import { MobilityConfig } from '../attendance/verification-config.provider';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

const SITE = { lat: 36.46, lng: 127.13 };
function metersEast(distM: number): { lat: number; lng: number } {
  const metersPerDegLng = 111_320 * Math.cos((SITE.lat * Math.PI) / 180);
  return { lat: SITE.lat, lng: SITE.lng + distM / metersPerDegLng };
}

const APP = { id: 'app-1', jobId: 'job-1', seniorId: 'senior-1', status: 'confirmed' };
// 픽업 토큰 윈도우[pickup-20m, pickup+30m]가 "지금"을 포함하도록 근미래 작업일 사용.
// composePickupTime 은 workDate 의 UTC y/m/d + startTime(HH:mm) 로 픽업시각을 만든다.
const NEAR = new Date(Date.now() + 5 * 60_000); // 5분 후
const HH = String(NEAR.getUTCHours()).padStart(2, '0');
const MM = String(NEAR.getUTCMinutes()).padStart(2, '0');
const JOB = {
  id: 'job-1',
  employerId: 'employer-1',
  siteLat: SITE.lat,
  siteLng: SITE.lng,
  pickupRequired: false,
  pickupLat: null as number | null,
  pickupLng: null as number | null,
  workDate: new Date(Date.UTC(NEAR.getUTCFullYear(), NEAR.getUTCMonth(), NEAR.getUTCDate())),
  startTime: `${HH}:${MM}`,
};

class FakePrisma {
  plans: Record<string, any> = {};
  boardings: any[] = [];
  jtis = new Set<string>();
  seq = 0;

  application = {
    findUnique: async ({ where }: any) => (where.id === APP.id ? { ...APP } : null),
  };
  job = {
    findUnique: async ({ where }: any) => (where.id === JOB.id ? { ...JOB } : null),
  };
  // mobilityPlan.update 만 서비스가 prisma 로 직접 호출(좌표 미사용 → 드리프트 영향 없음).
  mobilityPlan = {
    update: async ({ where, data }: any) => {
      const row = Object.values(this.plans).find((p: any) => p.id === where.id) as any;
      Object.assign(row, data);
      return row;
    },
  };
}

// 좌표 R/W 가 raw SQL 로 옮겨진 repo 를 모킹(스키마 드리프트 대응). 동일 plans/boardings 스토어 공유.
class FakeMobilityRepo {
  constructor(private readonly db: FakePrisma) {}
  async createPlan(input: any) {
    const row = { id: `mp-${++this.db.seq}`, arrivedAt: null, ...input };
    this.db.plans[input.applicationId] = row;
    return row;
  }
  async findPlanByApplicationId(applicationId: string) {
    return this.db.plans[applicationId] ?? null;
  }
  async findPlanById(id: string) {
    return Object.values(this.db.plans).find((p: any) => p.id === id) ?? null;
  }
}

class FakeBoardingRepo {
  constructor(private readonly db: FakePrisma) {}
  async createBoardingEvent(input: any) {
    if (input.tokenJti && this.db.jtis.has(input.tokenJti)) {
      // raw 쿼리 유니크 위반 모사: P2010 + meta.code 23505 (서비스 isUniqueViolation 가 409 매핑).
      throw { code: 'P2010', meta: { code: '23505' } };
    }
    if (input.tokenJti) this.db.jtis.add(input.tokenJti);
    const row = { id: `be-${++this.db.seq}`, ...input };
    this.db.boardings.push(row);
    return row;
  }
}

function build(configOverride: Record<string, string> = {}) {
  const prisma = new FakePrisma();
  const repo = new FakeMobilityRepo(prisma);
  const boarding = new FakeBoardingRepo(prisma);
  const jwt = new JwtService({ secret: 'test-secret-mobility' });
  const tokens = new BoardingTokenService(jwt);
  // 주의: @prisma/client 임포트가 .env 를 process.env 로 로드하고, ConfigService.get 은
  // 주입 config 보다 process.env 를 우선한다. 테스트 오버라이드가 .env 값에 덮이지 않도록
  // 오버라이드를 우선 조회하는 ConfigService 래퍼를 사용한다(프로덕션 동작은 그대로).
  const baseConfig = new ConfigService(configOverride);
  const cfgService = {
    get: <T = string>(key: string): T | undefined =>
      (Object.prototype.hasOwnProperty.call(configOverride, key)
        ? (configOverride[key] as unknown as T)
        : baseConfig.get<T>(key)),
  } as ConfigService;
  const cfg = new MobilityConfig(cfgService);
  const matchFallback = { searchAlternates: jest.fn(async () => {}) };
  const risk = { publish: jest.fn(async () => {}) };
  const notify = { notify: jest.fn(async () => {}) };
  const audit = { record: jest.fn(async () => {}) };
  const svc = new MobilityService(
    prisma as any,
    repo as any,
    boarding as any,
    audit as any,
    tokens,
    cfg,
    matchFallback as any,
    risk as any,
    notify as any,
  );
  return { svc, prisma, tokens, cfg, matchFallback, risk, notify };
}

const senior: AuthUser = { id: 'senior-1', role: 'senior' };
const system: AuthUser = { id: 'sys', role: 'system' };

describe('MobilityService (M5)', () => {
  describe('composePickupTime', () => {
    it('workDate + startTime(HH:mm) 조합', () => {
      const t = composePickupTime(new Date('2026-06-18T00:00:00Z'), '07:30');
      expect(t.toISOString()).toBe('2026-06-18T07:30:00.000Z');
    });
  });

  it('application.confirmed 훅: MobilityPlan(planned) 생성 + 멱등', async () => {
    const { svc, prisma, notify } = build();
    const p1 = await svc.createPlanForConfirmed('app-1');
    expect(p1?.status).toBe('planned');
    expect(notify.notify).toHaveBeenCalledWith(
      expect.objectContaining({ template: 'mobility_plan_ready' }),
    );
    // 멱등: 두번째 호출은 동일 계획 반환(중복 생성 없음)
    const p2 = await svc.createPlanForConfirmed('app-1');
    expect(p2?.id).toBe(p1?.id);
    expect(Object.keys(prisma.plans)).toHaveLength(1);
  });

  it('정상 관통: getPlan(토큰) → boarding(planned→boarding) → arrival(지오펜스 내부→arrived)', async () => {
    const { svc, prisma } = build();
    await svc.createPlanForConfirmed('app-1');

    const view = await svc.getPlan(senior, 'app-1');
    expect(view.status).toBe('planned');
    expect(view.boardingToken).toBeTruthy();
    expect(view.site).toEqual({ lat: SITE.lat, lng: SITE.lng });

    const boarding = await svc.recordBoarding(senior, {
      boardingToken: view.boardingToken,
      method: 'qr',
    });
    expect(boarding.mobilityStatus).toBe('boarding');
    expect(boarding.confidence).toBeCloseTo(0.95, 3);
    expect(prisma.plans['app-1'].status).toBe('boarding');

    const arrival = await svc.recordArrival(senior, 'app-1', metersEast(30));
    expect(arrival.inside).toBe(true);
    expect(arrival.status).toBe('arrived');
    expect(prisma.plans['app-1'].status).toBe('arrived');
  });

  it('T9 409: 동일 토큰(jti) 재사용 → ConflictException', async () => {
    const { svc } = build();
    await svc.createPlanForConfirmed('app-1');
    const view = await svc.getPlan(senior, 'app-1');
    await svc.recordBoarding(senior, { boardingToken: view.boardingToken, method: 'qr' });
    // 같은 토큰 재사용 → 이미 boarding 이므로 상태 전이 가드(409) 또는 jti 재사용(409)
    await expect(
      svc.recordBoarding(senior, { boardingToken: view.boardingToken, method: 'qr' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('토큰 application/plan 불일치(실재 plan, 다른 app) → 400', async () => {
    const { svc, tokens, prisma } = build();
    await svc.createPlanForConfirmed('app-1');
    const planId = prisma.plans['app-1'].id;
    // 실재하는 planId 를 가리키되 app 클레임은 다른 신청 → app/plan 값 불일치(400)
    const bad = tokens.issue('app-OTHER', planId, 'senior-1', new Date(), 20, 30);
    await expect(
      svc.recordBoarding(senior, { boardingToken: bad.token, method: 'qr' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('존재하지 않는 plan 토큰 → 404', async () => {
    const { svc, tokens } = build();
    const bad = tokens.issue('app-1', 'mp-missing', 'senior-1', new Date(), 20, 30);
    await expect(
      svc.recordBoarding(senior, { boardingToken: bad.token, method: 'qr' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('토큰 sub 불일치(타인 토큰)를 senior 가 사용 → 403', async () => {
    const { svc, tokens, prisma } = build();
    await svc.createPlanForConfirmed('app-1');
    const planId = prisma.plans['app-1'].id;
    const otherToken = tokens.issue('app-1', planId, 'senior-OTHER', new Date(), 20, 30);
    await expect(
      svc.recordBoarding(senior, { boardingToken: otherToken.token, method: 'qr' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('T12 NFC 격리: ENABLE_NFC_BLE=false 에서 method=nfc → 422', async () => {
    const { svc, prisma, tokens } = build();
    await svc.createPlanForConfirmed('app-1');
    const planId = prisma.plans['app-1'].id;
    const token = tokens.issue('app-1', planId, 'senior-1', new Date(), 20, 30);
    await expect(
      svc.recordBoarding(senior, { boardingToken: token.token, method: 'nfc' }),
    ).rejects.toMatchObject({ status: 422 });
  });

  it('ENABLE_NFC_BLE=true 면 nfc 허용', async () => {
    const { svc, prisma, tokens } = build({ ENABLE_NFC_BLE: 'true' });
    await svc.createPlanForConfirmed('app-1');
    const planId = prisma.plans['app-1'].id;
    const token = tokens.issue('app-1', planId, 'senior-1', new Date(), 20, 30);
    const r = await svc.recordBoarding(system, { boardingToken: token.token, method: 'nfc' });
    expect(r.mobilityStatus).toBe('boarding');
    expect(r.confidence).toBeCloseTo(0.95, 3);
  });

  describe('T10 미탑승 타임아웃', () => {
    it('pickup+grace 초과, planned → failed + RiskSignal(mobility) + 대체탐색 + 경고', async () => {
      const { svc, prisma, risk, matchFallback, notify } = build({ BOARDING_GRACE_MIN: '10' });
      // 직접 계획 주입(과거 픽업: pickup+grace 이미 초과)
      prisma.plans['app-1'] = {
        id: 'mp-timeout',
        applicationId: 'app-1',
        pickupLat: SITE.lat,
        pickupLng: SITE.lng,
        pickupTime: new Date(Date.now() - 60 * 60_000), // 1시간 전
        status: 'planned',
        arrivedAt: null,
      };
      const fired = await svc.onBoardingTimeout('mp-timeout');
      expect(fired).toBe(true);
      expect(prisma.plans['app-1'].status).toBe('failed');
      expect(risk.publish).toHaveBeenCalledWith('app-1', 'mobility', 'no_boarding');
      expect(matchFallback.searchAlternates).toHaveBeenCalledWith('app-1', 'no_boarding');
      expect(notify.notify).toHaveBeenCalledWith(
        expect.objectContaining({ template: 'no_boarding_warning' }),
      );
    });

    it('아직 유예 내면 타임아웃 미발동', async () => {
      const { svc, prisma, risk } = build({ BOARDING_GRACE_MIN: '10' });
      prisma.plans['app-1'] = {
        id: 'mp-future',
        applicationId: 'app-1',
        pickupLat: SITE.lat,
        pickupLng: SITE.lng,
        pickupTime: new Date(Date.now() + 60 * 60_000), // 미래
        status: 'planned',
        arrivedAt: null,
      };
      expect(await svc.onBoardingTimeout('mp-future')).toBe(false);
      expect(risk.publish).not.toHaveBeenCalled();
    });

    it('이미 boarding 이면 타임아웃 무시', async () => {
      const { svc, prisma, risk } = build();
      prisma.plans['app-1'] = {
        id: 'mp-boarded',
        applicationId: 'app-1',
        pickupLat: SITE.lat,
        pickupLng: SITE.lng,
        pickupTime: new Date(Date.now() - 60 * 60_000),
        status: 'boarding',
        arrivedAt: null,
      };
      expect(await svc.onBoardingTimeout('mp-boarded')).toBe(false);
      expect(risk.publish).not.toHaveBeenCalled();
    });
  });
});
