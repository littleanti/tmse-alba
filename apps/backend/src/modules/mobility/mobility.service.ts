import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MobilityConfig } from '../attendance/verification-config.provider';
import { BoardingTokenService } from './boarding-token.service';
import { decideMobilityTransition } from './mobility.state-machine';
import {
  METHOD_CONFIDENCE,
  type BoardingMethod,
  type MobilityStatus,
} from './enums/mobility.enums';
import {
  MATCH_FALLBACK_PORT,
  type MatchFallbackPort,
} from './ports/match-fallback.port';
import { RISK_SIGNAL_PORT, type RiskSignalPort } from './ports/risk-signal.port';
import { NOTIFICATION_PORT, type NotificationPort } from '../match/ports/notification.port';
import { evaluateGeofence } from '../attendance/geofence.logic';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

export interface MobilityPlanView {
  applicationId: string;
  status: MobilityStatus;
  pickup: { lat: number; lng: number; time: string };
  vehicleRef: string | null;
  routeSeq: number | null;
  site: { lat: number; lng: number };
  boardingToken: string;
  boardingTokenExpiresAt: string;
  prepNotes: string[];
  returnGuide: string;
}

export interface BoardingEventResult {
  boardingEventId: string;
  mobilityPlanId: string;
  method: BoardingMethod;
  confidence: number;
  mobilityStatus: MobilityStatus;
  eventTime: string;
}

interface ApplicationRow {
  id: string;
  jobId: string;
  seniorId: string;
  status: string;
}

interface JobRow {
  id: string;
  siteLat: number;
  siteLng: number;
  pickupRequired: boolean;
  pickupLat: number | null;
  pickupLng: number | null;
  workDate: Date | string;
  startTime: string;
}

interface PlanRow {
  id: string;
  applicationId: string;
  pickupLat: number;
  pickupLng: number;
  pickupTime: Date | string;
  vehicleRef: string | null;
  routeSeq: number | null;
  status: MobilityStatus;
  arrivedAt: Date | string | null;
}

function toIso(v: Date | string): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

/**
 * MobilityService (03_IMPL §M5.6) — 통근 계획 생성/조회/탑승/도착/타임아웃.
 *   - createPlanForConfirmed: application.confirmed 구독 훅 → MobilityPlan(planned) 생성.
 *   - getPlan: GET /v3/applications/{id}/mobility-plan → 픽업 정보 + 탑승 JWS 토큰.
 *   - recordBoarding: POST /v3/boarding-events → 토큰 검증 → BoardingEvent + planned→boarding.
 *   - recordArrival: 차량/단말 GPS 지오펜스 진입 → boarding→arrived.
 *   - onBoardingTimeout: pickup+grace 초과 미탑승 → failed + RiskSignal + 대체탐색.
 */
@Injectable()
export class MobilityService {
  private readonly logger = new Logger(MobilityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly tokens: BoardingTokenService,
    private readonly cfg: MobilityConfig,
    @Inject(MATCH_FALLBACK_PORT) private readonly matchFallback: MatchFallbackPort,
    @Inject(RISK_SIGNAL_PORT) private readonly risk: RiskSignalPort,
    @Inject(NOTIFICATION_PORT) private readonly notify: NotificationPort,
  ) {}

  /**
   * application.confirmed 구독 훅(03_IMPL §M5.2). MobilityPlan(planned) 멱등 생성.
   * 픽업 좌표/시간은 Job 의 pickup_* 가 있으면 사용하고, 없으면 작업지 좌표 기반 단순 계획.
   */
  async createPlanForConfirmed(applicationId: string): Promise<PlanRow | null> {
    const app = (await this.prisma.application.findUnique({
      where: { id: applicationId },
    })) as unknown as ApplicationRow | null;
    if (!app) {
      this.logger.warn(`createPlan: application 없음 ${applicationId}`);
      return null;
    }

    // 멱등: 이미 계획이 있으면 그대로(uq_mobility_plan_application).
    const existing = (await this.prisma.mobilityPlan.findUnique({
      where: { applicationId },
    })) as unknown as PlanRow | null;
    if (existing) return existing;

    const job = (await this.prisma.job.findUnique({
      where: { id: app.jobId },
    })) as unknown as JobRow | null;
    if (!job) {
      this.logger.warn(`createPlan: job 없음 ${app.jobId}`);
      return null;
    }

    const pickupLat = job.pickupRequired && job.pickupLat != null ? job.pickupLat : job.siteLat;
    const pickupLng = job.pickupRequired && job.pickupLng != null ? job.pickupLng : job.siteLng;
    const pickupTime = composePickupTime(job.workDate, job.startTime);

    const created = (await this.prisma.mobilityPlan.create({
      data: {
        applicationId,
        pickupLat,
        pickupLng,
        pickupTime,
        status: 'planned',
      },
    })) as unknown as PlanRow;

    await this.audit.record(
      'mobility.plan.created',
      'MobilityPlan',
      created.id,
      { applicationId, jobId: app.jobId },
      app.seniorId,
    );
    // 픽업 N분 전 알림은 스케줄러가 발송하나, 계획 생성 시점 안내도 발송.
    await this.notify.notify({
      recipientId: app.seniorId,
      template: 'mobility_plan_ready',
      payload: { applicationId, pickupTime: toIso(pickupTime) },
    });
    return created;
  }

  /** GET /v3/applications/{id}/mobility-plan (03_IMPL §M5.4.1). 픽업 정보 + 탑승 토큰. */
  async getPlan(actor: AuthUser, applicationId: string): Promise<MobilityPlanView> {
    const app = (await this.prisma.application.findUnique({
      where: { id: applicationId },
    })) as unknown as ApplicationRow | null;
    if (!app) throw new NotFoundException('application not found');

    // RBAC: senior 는 본인 신청만, agency_admin/system 은 조회 가능. employer 불가(컨트롤러 Roles).
    if (actor.role === 'senior' && app.seniorId !== actor.id) {
      throw new ForbiddenException('not your application');
    }

    const plan = (await this.prisma.mobilityPlan.findUnique({
      where: { applicationId },
    })) as unknown as PlanRow | null;
    if (!plan) throw new NotFoundException('mobility plan not yet created');

    const job = (await this.prisma.job.findUnique({
      where: { id: app.jobId },
    })) as unknown as JobRow | null;
    if (!job) throw new NotFoundException('job not found');

    const issued = this.tokens.issue(
      applicationId,
      plan.id,
      app.seniorId,
      new Date(plan.pickupTime),
      this.cfg.boardingTokenBeforeMin,
      this.cfg.boardingTokenAfterMin,
    );

    return {
      applicationId,
      status: plan.status,
      pickup: { lat: plan.pickupLat, lng: plan.pickupLng, time: toIso(plan.pickupTime) },
      vehicleRef: plan.vehicleRef,
      routeSeq: plan.routeSeq,
      site: { lat: job.siteLat, lng: job.siteLng },
      boardingToken: issued.token,
      boardingTokenExpiresAt: issued.expiresAt,
      prepNotes: ['모자', '물', '장갑'],
      returnGuide: '작업 종료 후 같은 차량으로 귀가합니다.',
    };
  }

  /** POST /v3/boarding-events (03_IMPL §M5.4.2). 토큰 검증 → BoardingEvent + planned→boarding. */
  async recordBoarding(
    actor: AuthUser,
    input: {
      boardingToken: string;
      method: BoardingMethod;
      geo?: { lat: number; lng: number };
      clientEventTime?: string;
    },
  ): Promise<BoardingEventResult> {
    // NFC/BLE 격리(03_IMPL §M5.6.6): 플래그 off 면 422.
    if ((input.method === 'nfc' || input.method === 'ble') && !this.cfg.enableNfcBle) {
      throw new UnprocessableEntityException(`method ${input.method} disabled (NFC/BLE PoC 전)`);
    }

    // 서명/만료/aud/형식 검증(서비스가 잡는 예외: 401/410/400).
    const claims = this.tokens.verify(input.boardingToken);

    const plan = (await this.prisma.mobilityPlan.findUnique({
      where: { id: claims.mobilityPlanId },
    })) as unknown as PlanRow | null;
    if (!plan) throw new NotFoundException('mobility plan not found');

    // app/mp/sub 값 일치(03_IMPL §M5.6.1): 토큰 대상과 계획/신청 일치 확인.
    if (plan.applicationId !== claims.applicationId) {
      throw new BadRequestException('token application/plan mismatch'); // 400
    }
    // senior 호출 시 본인 토큰만(system 은 차량 단말 대행 허용).
    if (actor.role === 'senior' && claims.seniorId !== actor.id) {
      throw new ForbiddenException('boarding token subject mismatch');
    }

    // 상태 전이 가드: planned→boarding 만 합법(역전이/중복 차단).
    const decision = decideMobilityTransition(plan.status, 'boarding');
    if (decision.kind === 'illegal') {
      throw new ConflictException(`illegal mobility transition: ${plan.status} -> boarding`);
    }

    const confidence = METHOD_CONFIDENCE[input.method];
    const eventTime = input.clientEventTime ? new Date(input.clientEventTime) : new Date();

    // jti 재사용(중복 탑승)은 uq_boarding_jti 로 차단 → P2002 시 409.
    let created: { id: string; eventTime: Date | string };
    try {
      created = (await this.prisma.boardingEvent.create({
        data: {
          mobilityPlanId: plan.id,
          seniorId: claims.seniorId,
          method: input.method,
          confidence,
          eventTime,
          geoLat: input.geo?.lat ?? null,
          geoLng: input.geo?.lng ?? null,
          tokenJti: claims.jti,
        },
      })) as unknown as { id: string; eventTime: Date | string };
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('boarding token already used (jti reuse)'); // 409
      }
      throw err;
    }

    // planned→boarding (noop 이면 멱등; 위 가드로 illegal 은 이미 차단).
    if (decision.kind === 'ok') {
      await this.prisma.mobilityPlan.update({
        where: { id: plan.id },
        data: { status: 'boarding' },
      });
    }

    await this.audit.record(
      'mobility.boarding.recorded',
      'BoardingEvent',
      created.id,
      { mobilityPlanId: plan.id, method: input.method, confidence },
      claims.seniorId,
    );
    await this.notify.notify({
      recipientId: claims.seniorId,
      template: 'boarding_confirmed',
      payload: { applicationId: plan.applicationId },
    });

    return {
      boardingEventId: created.id,
      mobilityPlanId: plan.id,
      method: input.method,
      confidence,
      mobilityStatus: 'boarding',
      eventTime: toIso(created.eventTime),
    };
  }

  /**
   * 도착 지오펜스 판정(03_IMPL §M5.6.2). 차량/단말 GPS 가 작업지 반경 진입 시 boarding→arrived.
   * 반환: { inside, distanceM, status }. 진입(또는 경계 완충)+boarding 상태일 때만 전이.
   */
  async recordArrival(
    actor: AuthUser,
    applicationId: string,
    device: { lat: number; lng: number },
  ): Promise<{ inside: boolean; distanceM: number; status: MobilityStatus }> {
    const app = (await this.prisma.application.findUnique({
      where: { id: applicationId },
    })) as unknown as ApplicationRow | null;
    if (!app) throw new NotFoundException('application not found');
    if (actor.role === 'senior' && app.seniorId !== actor.id) {
      throw new ForbiddenException('not your application');
    }

    const plan = (await this.prisma.mobilityPlan.findUnique({
      where: { applicationId },
    })) as unknown as PlanRow | null;
    if (!plan) throw new NotFoundException('mobility plan not found');

    const job = (await this.prisma.job.findUnique({
      where: { id: app.jobId },
    })) as unknown as JobRow | null;
    if (!job) throw new NotFoundException('job not found');

    const geo = evaluateGeofence(
      { lat: job.siteLat, lng: job.siteLng },
      { lat: device.lat, lng: device.lng },
      this.cfg.geofence,
    );

    let status = plan.status;
    if (geo.inside && decideMobilityTransition(plan.status, 'arrived').kind === 'ok') {
      await this.prisma.mobilityPlan.update({
        where: { id: plan.id },
        data: { status: 'arrived', arrivedAt: new Date() },
      });
      status = 'arrived';
      await this.audit.record(
        'mobility.arrived',
        'MobilityPlan',
        plan.id,
        { applicationId, distanceM: Math.round(geo.distanceM) },
        app.seniorId,
      );
      await this.notify.notify({
        recipientId: app.seniorId,
        template: 'mobility_arrived',
        payload: { applicationId },
      });
    }

    return { inside: geo.inside, distanceM: geo.distanceM, status };
  }

  /**
   * 미탑승 타임아웃(03_IMPL §M5.6.5). pickup_time + boardingGraceMin 초과까지 boarding 미발생.
   * planned 상태일 때만 failed 전이 + RiskSignal(mobility) + 대체 후보 탐색 + 경고 알림.
   * 스케줄러가 호출(본 마일스톤은 메서드 제공; 단위 테스트로 검증).
   */
  async onBoardingTimeout(planId: string): Promise<boolean> {
    const plan = (await this.prisma.mobilityPlan.findUnique({
      where: { id: planId },
    })) as unknown as PlanRow | null;
    if (!plan) return false;
    if (plan.status !== 'planned') return false; // 이미 탑승/도착/실패면 무시

    const deadline = new Date(plan.pickupTime).getTime() + this.cfg.boardingGraceMin * 60_000;
    if (Date.now() < deadline) return false; // 아직 유예 내

    await this.prisma.mobilityPlan.update({
      where: { id: plan.id },
      data: { status: 'failed' },
    });

    const app = (await this.prisma.application.findUnique({
      where: { id: plan.applicationId },
    })) as unknown as ApplicationRow | null;
    const seniorId = app?.seniorId ?? '';

    await this.audit.record(
      'mobility.no_boarding',
      'MobilityPlan',
      plan.id,
      { applicationId: plan.applicationId },
      seniorId || null,
    );
    await this.risk.publish(plan.applicationId, 'mobility', 'no_boarding');
    await this.matchFallback.searchAlternates(plan.applicationId, 'no_boarding');
    if (seniorId) {
      await this.notify.notify({
        recipientId: seniorId,
        template: 'no_boarding_warning',
        payload: { applicationId: plan.applicationId },
      });
    }
    return true;
  }
}

/**
 * 작업일(workDate, date) + 시작시각(startTime 'HH:mm') → 픽업 기준시각.
 * 픽업 정밀 시간이 별도로 없을 때 작업 시작시각을 픽업 기준으로 사용한다(1차 단순 계획).
 */
export function composePickupTime(workDate: Date | string, startTime: string): Date {
  const base = workDate instanceof Date ? workDate : new Date(workDate);
  const m = /^(\d{2}):(\d{2})$/.exec(startTime);
  const h = m ? Number(m[1]) : 8;
  const min = m ? Number(m[2]) : 0;
  return new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), h, min, 0, 0),
  );
}

/** Prisma P2002(유니크 위반) 판정(타입 의존 없이 코드 검사). */
function isUniqueViolation(err: unknown): boolean {
  return !!err && typeof err === 'object' && (err as { code?: string }).code === 'P2002';
}
