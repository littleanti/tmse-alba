import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AttendanceService } from './attendance.service';
import { MobilityConfig } from './verification-config.provider';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

/**
 * AttendanceService 통합 단위 테스트(Prisma 모킹, 00_BUILD_CONTEXT §5).
 * 점수 신호 종합·후속 발행 분기(verified/pending/rejected)·RBAC·멱등을 검증한다.
 */

interface AttRow {
  id: string;
  applicationId: string;
  type: string;
  method: string;
  confidence: number;
  eventTime: Date;
  geoLat: number | null;
  geoLng: number | null;
  actorId?: string | null;
}

const SITE = { lat: 36.46, lng: 127.13 };

function metersEast(distM: number): { lat: number; lng: number } {
  const metersPerDegLng = 111_320 * Math.cos((SITE.lat * Math.PI) / 180);
  return { lat: SITE.lat, lng: SITE.lng + distM / metersPerDegLng };
}

const APP = { id: 'app-1', jobId: 'job-1', seniorId: 'senior-1' };
const JOB = {
  id: 'job-1',
  employerId: 'employer-1',
  siteLat: SITE.lat,
  siteLng: SITE.lng,
  startTime: '08:00',
  endTime: '17:00',
};

class FakePrisma {
  attendance: AttRow[] = [];
  proofStore: Record<string, any> = {};
  seq = 0;

  application = {
    findUnique: async ({ where }: any) => (where.id === APP.id ? { ...APP } : null),
  };
  job = {
    findUnique: async ({ where }: any) => (where.id === JOB.id ? { ...JOB } : null),
  };
  workCompletionProof = {
    upsert: async ({ where, create, update }: any) => {
      const existing = this.proofStore[where.applicationId];
      const merged = existing
        ? { ...existing, ...update }
        : { id: `proof-${where.applicationId}`, createdAt: new Date(), ...create };
      this.proofStore[where.applicationId] = merged;
      return merged;
    },
    findUnique: async ({ where }: any) => this.proofStore[where.applicationId] ?? null,
  };
}

// 좌표 R/W 가 raw SQL 로 옮겨진 repo 를 모킹(스키마 드리프트 대응). 동일 attendance 스토어 공유.
class FakeAttendanceRepo {
  constructor(private readonly db: FakePrisma) {}
  async createEvent(input: any) {
    const row: AttRow = { id: `ae-${++this.db.seq}`, ...input };
    this.db.attendance.push(row);
    return { id: row.id };
  }
  async findEventsByApplication(applicationId: string) {
    return this.db.attendance
      .filter((e) => e.applicationId === applicationId)
      .sort((a, b) => +new Date(a.eventTime) - +new Date(b.eventTime));
  }
  async findFirstEmployerConfirm(applicationId: string) {
    const row = this.db.attendance.find(
      (e) => e.applicationId === applicationId && e.method === 'employer_confirm',
    );
    return row ? { id: row.id } : null;
  }
}

function buildService() {
  const prisma = new FakePrisma();
  const repo = new FakeAttendanceRepo(prisma);
  const cfg = new MobilityConfig(new ConfigService({}));
  const payout = { triggerForCompletion: jest.fn(async () => {}) };
  const trust = { onWorkCompleted: jest.fn(async () => {}) };
  const reverify = { enqueue: jest.fn(async () => {}), pending: jest.fn(async () => []) };
  const risk = { publish: jest.fn(async () => {}) };
  const notify = { notify: jest.fn(async () => {}) };
  const audit = { record: jest.fn(async () => {}) };

  const svc = new AttendanceService(
    prisma as any,
    repo as any,
    audit as any,
    cfg,
    payout as any,
    trust as any,
    reverify as any,
    risk as any,
    notify as any,
  );
  return { svc, prisma, payout, trust, reverify, risk, notify, cfg };
}

const senior: AuthUser = { id: 'senior-1', role: 'senior' };
const employer: AuthUser = { id: 'employer-1', role: 'employer' };

describe('AttendanceService (M5)', () => {
  it('정상 관통: qr check_in(지오펜스 내부, 시간 내) + employer_confirm → verified + Payout/Trust/알림', async () => {
    const { svc, payout, trust, notify, risk } = buildService();

    // check_in: qr, 지오펜스 내부, 08:30(윈도우 내)
    await svc.recordAttendance(senior, {
      applicationId: 'app-1',
      type: 'check_in',
      method: 'qr',
      geo: metersEast(30),
      clientEventTime: '2026-06-18T08:30:00Z',
    });

    // 구인자 전자확인
    const res = await svc.completionConfirm(employer, 'app-1', true, '정상');
    expect(res.proof.status).toBe('verified');
    // qr=0.95*0.35 + geo=1*0.25 + time=1*0.20 + confirm=1*0.20 = 0.9825 → verified
    expect(res.proof.verificationScore).toBeGreaterThanOrEqual(0.75);
    expect(payout.triggerForCompletion).toHaveBeenCalledTimes(1);
    expect(trust.onWorkCompleted).toHaveBeenCalledTimes(1);
    expect(notify.notify).toHaveBeenCalledWith(
      expect.objectContaining({ template: 'work_completed' }),
    );
    expect(risk.publish).not.toHaveBeenCalled();
  });

  it('경계: QR 누락 + 지오펜스만(경계 0.5) → rejected 또는 pending (verified 아님)', async () => {
    const { svc, payout } = buildService();
    // gps check_in, 경계 완충 거리(100m → signal 0.5), 시간 윈도우 내
    await svc.recordAttendance(senior, {
      applicationId: 'app-1',
      type: 'check_in',
      method: 'gps',
      geo: metersEast(100),
      clientEventTime: '2026-06-18T08:30:00Z',
    });
    const proof = await svc.finalizeIfReady('app-1');
    // qr=0, geo=0.5*0.25=0.125, time=0.20, confirm=0 → 0.325 → rejected_or_no_show
    expect(proof.verificationScore).toBeCloseTo(0.325, 3);
    expect(proof.status).toBe('rejected_or_no_show');
    expect(payout.triggerForCompletion).not.toHaveBeenCalled();
  });

  it('경계: QR 누락 + 지오펜스 내부 + 시간 + 구인자확인 → pending_auto_retry → 재평가 큐', async () => {
    const { svc, reverify, payout } = buildService();
    // gps(qrNfc=0), 지오펜스 내부(1.0), 시간 내(1.0)
    await svc.recordAttendance(senior, {
      applicationId: 'app-1',
      type: 'check_in',
      method: 'gps',
      geo: metersEast(30),
      clientEventTime: '2026-06-18T08:30:00Z',
    });
    const res = await svc.completionConfirm(employer, 'app-1', true);
    // qr=0, geo=0.25, time=0.20, confirm=0.20 → 0.65 → pending_auto_retry
    expect(res.proof.verificationScore).toBeCloseTo(0.65, 3);
    expect(res.proof.status).toBe('pending_auto_retry');
    expect(reverify.enqueue).toHaveBeenCalledWith('app-1', expect.any(Number));
    expect(payout.triggerForCompletion).not.toHaveBeenCalled();
  });

  it('T13 멱등: completion-confirm 2회 → employer_confirm 1건만 기록', async () => {
    const { svc, prisma } = buildService();
    await svc.completionConfirm(employer, 'app-1', true);
    await svc.completionConfirm(employer, 'app-1', true);
    const confirms = prisma.attendance.filter((e) => e.method === 'employer_confirm');
    expect(confirms).toHaveLength(1);
  });

  it('T15 RBAC: 타 공고 구인자 completion-confirm → 403', async () => {
    const { svc } = buildService();
    const other: AuthUser = { id: 'employer-OTHER', role: 'employer' };
    await expect(svc.completionConfirm(other, 'app-1', true)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('senior 가 타인 신청 attendance → 403', async () => {
    const { svc } = buildService();
    const other: AuthUser = { id: 'senior-OTHER', role: 'senior' };
    await expect(
      svc.recordAttendance(other, { applicationId: 'app-1', type: 'check_in', method: 'qr' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('없는 신청 → 404', async () => {
    const { svc } = buildService();
    await expect(svc.getProof(senior, 'nope')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('증빙 미생성 시 getProof → 404', async () => {
    const { svc } = buildService();
    await expect(svc.getProof(senior, 'app-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('T16 재평가: pending 후 QR 신호 보강 → verified 승격', async () => {
    const { svc } = buildService();
    // 1차: gps + geo + confirm → pending(0.65)
    await svc.recordAttendance(senior, {
      applicationId: 'app-1',
      type: 'check_in',
      method: 'gps',
      geo: metersEast(30),
      clientEventTime: '2026-06-18T08:30:00Z',
    });
    const first = await svc.completionConfirm(employer, 'app-1', true);
    expect(first.proof.status).toBe('pending_auto_retry');

    // 2차: qr 신호 보강 후 재평가
    await svc.recordAttendance(senior, {
      applicationId: 'app-1',
      type: 'check_in',
      method: 'qr',
      geo: metersEast(30),
      clientEventTime: '2026-06-18T08:30:00Z',
    });
    const proof = await svc.finalizeIfReady('app-1');
    expect(proof.status).toBe('verified');
  });
});
