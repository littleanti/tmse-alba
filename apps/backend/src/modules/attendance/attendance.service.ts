import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MobilityConfig } from './verification-config.provider';
import {
  computeVerification,
  type VerificationSignals,
  type VerificationResult,
} from './verification.logic';
import { evaluateGeofence } from './geofence.logic';
import { dateToMinutesOfDay, hhmmToMinutes, timeWindowSignal } from './time-window.logic';
import {
  METHOD_CONFIDENCE,
  type AttendanceMethod,
  type AttendanceType,
} from '../mobility/enums/mobility.enums';
import { PAYOUT_TRIGGER_PORT, type PayoutTriggerPort } from './ports/payout-trigger.port';
import { TRUST_UPDATE_PORT, type TrustUpdatePort } from './ports/trust-update.port';
import { REVERIFY_QUEUE_PORT, type ReverifyQueuePort } from './ports/reverify-queue.port';
import { RISK_SIGNAL_PORT, type RiskSignalPort } from '../mobility/ports/risk-signal.port';
import { NOTIFICATION_PORT, type NotificationPort } from '../match/ports/notification.port';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

export interface AttendanceEventResult {
  attendanceEventId: string;
  applicationId: string;
  type: AttendanceType;
  method: AttendanceMethod;
  confidence: number;
  geofenceInside: boolean;
  timeWindowOk: boolean;
}

export interface ProofView {
  applicationId: string;
  status: VerificationResult['status'] | 'pending';
  verificationScore: number;
  signals: { qrNfc: number; geofence: number; timeWindow: number; employerConfirm: number };
  checkInEventId: string | null;
  checkOutEventId: string | null;
  ruleVersion: string;
  createdAt: string;
}

export interface CompletionConfirmResult {
  applicationId: string;
  employerConfirmRecorded: boolean;
  proof: {
    verificationScore: number;
    status: VerificationResult['status'];
    signals: { qrNfc: number; geofence: number; timeWindow: number; employerConfirm: number };
  };
}

interface ApplicationRow {
  id: string;
  jobId: string;
  seniorId: string;
}

interface JobRow {
  id: string;
  employerId: string;
  siteLat: number;
  siteLng: number;
  startTime: string;
  endTime: string;
}

interface AttendanceRow {
  id: string;
  applicationId: string;
  type: AttendanceType;
  method: AttendanceMethod;
  confidence: unknown;
  eventTime: Date | string;
  geoLat: number | null;
  geoLng: number | null;
}

interface ProofRow {
  id: string;
  applicationId: string;
  checkInEventId: string | null;
  checkOutEventId: string | null;
  verificationScore: unknown;
  qrNfcSignal: unknown;
  geofenceSignal: unknown;
  timeWindowSignal: unknown;
  employerConfirmSignal: unknown;
  status: ProofView['status'];
  ruleVersion: string;
  createdAt: Date | string;
}

function toIso(v: Date | string): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}
function toNum(v: unknown): number {
  return typeof v === 'number' ? v : Number(v);
}

/**
 * AttendanceService (03_IMPL §M5.6.3/§M5.6.4) — 출근/퇴근 이벤트 기록 + 신호 산출 + 검증 트리거.
 * 신호 가중치/임계값은 MobilityConfig 로 주입(코드 상수 금지). 후속(verified/pending/rejected)은 Port.
 */
@Injectable()
export class AttendanceService {
  private readonly logger = new Logger(AttendanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cfg: MobilityConfig,
    @Inject(PAYOUT_TRIGGER_PORT) private readonly payout: PayoutTriggerPort,
    @Inject(TRUST_UPDATE_PORT) private readonly trust: TrustUpdatePort,
    @Inject(REVERIFY_QUEUE_PORT) private readonly reverify: ReverifyQueuePort,
    @Inject(RISK_SIGNAL_PORT) private readonly risk: RiskSignalPort,
    @Inject(NOTIFICATION_PORT) private readonly notify: NotificationPort,
  ) {}

  /** POST /v3/attendance-events (03_IMPL §M5.4.3). 기록 후 검증 점수 재계산. */
  async recordAttendance(
    actor: AuthUser,
    input: {
      applicationId: string;
      type: AttendanceType;
      method: AttendanceMethod;
      siteToken?: string;
      geo?: { lat: number; lng: number };
      clientEventTime?: string;
    },
  ): Promise<AttendanceEventResult> {
    // NFC/BLE 격리: nfc method off 면 422 (employer_confirm 은 별도 엔드포인트지만 method 허용).
    if (input.method === 'nfc' && !this.cfg.enableNfcBle) {
      throw new UnprocessableEntityException('method nfc disabled (NFC/BLE PoC 전)');
    }

    const { app, job } = await this.loadAppJob(input.applicationId);

    // RBAC(대상 일치): senior 는 본인 qr/nfc/gps. employer_confirm 은 전용 엔드포인트 사용(여기선 거부).
    if (input.method === 'employer_confirm') {
      throw new ForbiddenException('use completion-confirm endpoint for employer_confirm');
    }
    if (actor.role === 'senior' && app.seniorId !== actor.id) {
      throw new ForbiddenException('not your application');
    }

    const eventTime = input.clientEventTime ? new Date(input.clientEventTime) : new Date();

    // 신호 산출(이벤트 단위 보조 신호: 컨트롤러 응답용). 점수 산출은 collectSignals 가 종합.
    const geoEval = input.geo
      ? evaluateGeofence(
          { lat: job.siteLat, lng: job.siteLng },
          { lat: input.geo.lat, lng: input.geo.lng },
          this.cfg.geofence,
        )
      : { inside: false, distanceM: Number.POSITIVE_INFINITY, signal: 0 };

    const windowMin = this.windowFor(input.type, job);
    const tw = timeWindowSignal(
      dateToMinutesOfDay(eventTime),
      windowMin.start,
      windowMin.end,
      this.cfg.timeWindow,
    );

    const confidence = METHOD_CONFIDENCE[input.method as keyof typeof METHOD_CONFIDENCE] ?? 0.7;

    const created = (await this.prisma.attendanceEvent.create({
      data: {
        applicationId: input.applicationId,
        type: input.type,
        method: input.method,
        confidence,
        eventTime,
        geoLat: input.geo?.lat ?? null,
        geoLng: input.geo?.lng ?? null,
      },
    })) as unknown as { id: string };

    await this.audit.record(
      'attendance.recorded',
      'AttendanceEvent',
      created.id,
      { applicationId: input.applicationId, type: input.type, method: input.method },
      actor.id,
    );

    // 검증 점수 재계산(비동기 트리거 의미; 여기서는 직접 호출).
    await this.finalizeIfReady(input.applicationId);

    return {
      attendanceEventId: created.id,
      applicationId: input.applicationId,
      type: input.type,
      method: input.method,
      confidence,
      geofenceInside: geoEval.inside,
      timeWindowOk: tw >= 1.0,
    };
  }

  /**
   * POST /v3/applications/{id}/completion-confirm (03_IMPL §M5.4.4) — 구인자 전자확인.
   * 멱등: 이미 employer_confirm 이 있으면 새로 기록하지 않고 현재 증빙으로 200 반환(T13).
   */
  async completionConfirm(
    actor: AuthUser,
    applicationId: string,
    confirmed: boolean,
    note?: string,
    clientEventTime?: string,
  ): Promise<CompletionConfirmResult> {
    const { job } = await this.loadAppJob(applicationId);

    // RBAC: 해당 공고 소유 구인자만(T15). employer.id == job.employerId.
    if (actor.role !== 'employer' || job.employerId !== actor.id) {
      throw new ForbiddenException('not the job owner');
    }

    if (confirmed) {
      const existing = (await this.prisma.attendanceEvent.findFirst({
        where: { applicationId, method: 'employer_confirm' },
      })) as unknown as { id: string } | null;

      if (!existing) {
        const ev = (await this.prisma.attendanceEvent.create({
          data: {
            applicationId,
            type: 'check_out',
            method: 'employer_confirm',
            confidence: METHOD_CONFIDENCE.employer_confirm,
            eventTime: clientEventTime ? new Date(clientEventTime) : new Date(),
            actorId: actor.id,
          },
        })) as unknown as { id: string };
        await this.audit.record(
          'attendance.employer_confirm',
          'AttendanceEvent',
          ev.id,
          { applicationId, note: note ?? null },
          actor.id,
        );
      }
    }

    const proof = await this.finalizeIfReady(applicationId);
    return {
      applicationId,
      employerConfirmRecorded: confirmed,
      proof: {
        verificationScore: proof.verificationScore,
        status: proof.status === 'pending' ? 'pending_auto_retry' : proof.status,
        signals: proof.signals,
      },
    };
  }

  /** GET /v3/applications/{id}/completion-proof (03_IMPL §M5.4.5). */
  async getProof(actor: AuthUser, applicationId: string): Promise<ProofView> {
    const app = (await this.prisma.application.findUnique({
      where: { id: applicationId },
    })) as unknown as ApplicationRow | null;
    if (!app) throw new NotFoundException('application not found');

    if (actor.role === 'senior' && app.seniorId !== actor.id) {
      throw new ForbiddenException('not your application');
    }
    if (actor.role === 'employer') {
      const job = (await this.prisma.job.findUnique({
        where: { id: app.jobId },
      })) as unknown as JobRow | null;
      if (!job || job.employerId !== actor.id) throw new ForbiddenException('not the job owner');
    }

    const proof = (await this.prisma.workCompletionProof.findUnique({
      where: { applicationId },
    })) as unknown as ProofRow | null;
    if (!proof) throw new NotFoundException('completion proof not yet created');

    return this.toProofView(proof);
  }

  /**
   * 검증 트리거·후속 발행(03_IMPL §M5.6.4). 신호 종합 → computeVerification → upsert proof →
   * verified: Trust+Payout+알림 / pending_auto_retry: 재평가 큐 / rejected_or_no_show: RiskSignal.
   */
  async finalizeIfReady(applicationId: string): Promise<ProofView> {
    const { app, job } = await this.loadAppJob(applicationId);
    const { signals, checkInEventId, checkOutEventId } = await this.collectSignals(
      applicationId,
      job,
    );
    const result = computeVerification(signals, this.cfg.verification);

    // 이전 상태 조회: 후속 발행은 "verified 진입 1회"만(T14). 이미 verified 면 재발행 금지(멱등).
    const prev = (await this.prisma.workCompletionProof.findUnique({
      where: { applicationId },
    })) as unknown as ProofRow | null;
    const prevStatus = prev?.status ?? 'pending';

    const proof = (await this.prisma.workCompletionProof.upsert({
      where: { applicationId },
      create: {
        applicationId,
        checkInEventId,
        checkOutEventId,
        verificationScore: result.score,
        qrNfcSignal: signals.qrNfc,
        geofenceSignal: signals.geofence,
        timeWindowSignal: signals.timeWindow,
        employerConfirmSignal: signals.employerConfirm,
        status: result.status,
        ruleVersion: this.cfg.verification.ruleVersion,
      },
      update: {
        checkInEventId,
        checkOutEventId,
        verificationScore: result.score,
        qrNfcSignal: signals.qrNfc,
        geofenceSignal: signals.geofence,
        timeWindowSignal: signals.timeWindow,
        employerConfirmSignal: signals.employerConfirm,
        status: result.status,
        ruleVersion: this.cfg.verification.ruleVersion,
      },
    })) as unknown as ProofRow;

    await this.audit.record(
      'work_completion.judged',
      'WorkCompletionProof',
      proof.id,
      { applicationId, status: result.status, score: result.score },
      app.seniorId,
    );

    await this.dispatchAfterJudge(applicationId, app.seniorId, proof.id, result, prevStatus);

    return this.toProofView(proof);
  }

  /**
   * 판정 후 후속 발행(Port). verified/pending_auto_retry/rejected_or_no_show 분기.
   * 이미 verified 였던 신청은 후속을 재발행하지 않는다(T14 "verified 도달 1회").
   * 재평가 큐는 jobId=applicationId 멱등이므로 pending 재진입 시 재등록해도 안전하다.
   */
  private async dispatchAfterJudge(
    applicationId: string,
    seniorId: string,
    proofId: string,
    result: VerificationResult,
    prevStatus: ProofView['status'],
  ): Promise<void> {
    if (prevStatus === 'verified') return; // 종단 도달분은 1회만 발행

    if (result.status === 'verified') {
      await this.trust.onWorkCompleted(seniorId, applicationId, result.score);
      await this.payout.triggerForCompletion(applicationId, proofId); // 멱등키는 Payout(M6)
      await this.notify.notify({
        recipientId: seniorId,
        template: 'work_completed',
        payload: { applicationId },
      });
    } else if (result.status === 'pending_auto_retry') {
      await this.reverify.enqueue(applicationId, this.cfg.reverifyDelayMs);
    } else {
      await this.risk.publish(applicationId, 'attendance', 'rejected_or_no_show');
    }
  }

  /**
   * 신호 종합(03_IMPL §M5.6.3 신호 산출 규칙).
   * - qrNfc: qr/nfc method 이벤트의 최고 confidence(없으면 0).
   * - geofence: geo 가 있는 이벤트 중 작업지 지오펜스 최고 신호(없으면 0).
   * - timeWindow: check_in/out 이벤트의 시간대 신호 최댓값(없으면 0).
   * - employerConfirm: employer_confirm 이벤트 존재 시 1.0.
   * checkIn/checkOut event id 는 각 type 의 최신 이벤트.
   */
  async collectSignals(
    applicationId: string,
    job: JobRow,
  ): Promise<{
    signals: VerificationSignals;
    checkInEventId: string | null;
    checkOutEventId: string | null;
  }> {
    const events = (await this.prisma.attendanceEvent.findMany({
      where: { applicationId },
      orderBy: { eventTime: 'asc' },
    })) as unknown as AttendanceRow[];

    let qrNfc = 0;
    let geofence = 0;
    let timeWindow = 0;
    let employerConfirm = 0;
    let checkInEventId: string | null = null;
    let checkOutEventId: string | null = null;

    for (const e of events) {
      const conf = toNum(e.confidence);
      if (e.method === 'qr' || e.method === 'nfc') {
        qrNfc = Math.max(qrNfc, conf);
      }
      if (e.method === 'employer_confirm') {
        employerConfirm = 1.0;
      }
      if (e.geoLat != null && e.geoLng != null) {
        const g = evaluateGeofence(
          { lat: job.siteLat, lng: job.siteLng },
          { lat: e.geoLat, lng: e.geoLng },
          this.cfg.geofence,
        );
        geofence = Math.max(geofence, g.signal);
      }
      const windowMin = this.windowFor(e.type, job);
      const tw = timeWindowSignal(
        dateToMinutesOfDay(new Date(e.eventTime)),
        windowMin.start,
        windowMin.end,
        this.cfg.timeWindow,
      );
      timeWindow = Math.max(timeWindow, tw);

      if (e.type === 'check_in') checkInEventId = e.id; // 최신(정렬 asc → 마지막이 최신)
      if (e.type === 'check_out') checkOutEventId = e.id;
    }

    return {
      signals: { qrNfc, geofence, timeWindow, employerConfirm },
      checkInEventId,
      checkOutEventId,
    };
  }

  private windowFor(_type: AttendanceType, job: JobRow): { start: number; end: number } {
    // 시간대 신호는 이벤트가 근무 허용 윈도우[start_time, end_time] 안에서 발생했는지로 판정한다
    // (03_IMPL §M5.6.3). check_in/check_out 모두 동일 근무 윈도우를 기준으로 하고,
    // 경계 밖 ±grace 선형 감쇠는 timeWindowSignal 이 처리한다.
    const start = hhmmToMinutes(job.startTime);
    const end = hhmmToMinutes(job.endTime);
    return { start, end };
  }

  private async loadAppJob(
    applicationId: string,
  ): Promise<{ app: ApplicationRow; job: JobRow }> {
    const app = (await this.prisma.application.findUnique({
      where: { id: applicationId },
    })) as unknown as ApplicationRow | null;
    if (!app) throw new NotFoundException('application not found');
    const job = (await this.prisma.job.findUnique({
      where: { id: app.jobId },
    })) as unknown as JobRow | null;
    if (!job) throw new NotFoundException('job not found');
    return { app, job };
  }

  private toProofView(proof: ProofRow): ProofView {
    return {
      applicationId: proof.applicationId,
      status: proof.status,
      verificationScore: toNum(proof.verificationScore),
      signals: {
        qrNfc: toNum(proof.qrNfcSignal),
        geofence: toNum(proof.geofenceSignal),
        timeWindow: toNum(proof.timeWindowSignal),
        employerConfirm: toNum(proof.employerConfirmSignal),
      },
      checkInEventId: proof.checkInEventId,
      checkOutEventId: proof.checkOutEventId,
      ruleVersion: proof.ruleVersion,
      createdAt: toIso(proof.createdAt),
    };
  }
}
