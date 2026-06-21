import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { InProcessEventBus } from '../../../common/events/in-process-event-bus';
import { TrustService } from '../application/trust.service';
import { RiskService } from '../application/risk.service';
import { NoshowPreventionService } from '../application/noshow-prevention.service';

/**
 * TrustSubscribers (03_IMPL §M7.5.2) — 도메인 이벤트 → TrustScore 증분 갱신 / 위험 신호 / 노쇼 예방.
 *
 * 인프로세스 버스(EventsModule 글로벌 싱글턴)를 구독한다. 발행 지점은 발행 모듈(M4/M5)이 소유하며
 * 본 구독자는 핸들러만 등록한다(발행자 본문 비수정). M5 가 Port(TrustUpdate/RiskSignal)로 직접
 * 호출하는 경로(work.completed/no_show/no_boarding)는 어댑터가 담당하고, 본 구독자는 버스로 흐르는
 * 이벤트(application.confirmed 등) + 향후 발행될 이벤트(cancelled/boarding.result/review.submitted)를 잇는다.
 *
 * 핸들러 예외는 버스가 흡수하므로(InProcessEventBus) 한 구독자 실패가 발행자/타 구독자를 깨지 않는다.
 */
@Injectable()
export class TrustSubscribers implements OnModuleInit {
  private readonly logger = new Logger(TrustSubscribers.name);

  constructor(
    private readonly bus: InProcessEventBus,
    private readonly prisma: PrismaService,
    private readonly trust: TrustService,
    private readonly risk: RiskService,
    private readonly noshow: NoshowPreventionService,
  ) {}

  onModuleInit(): void {
    // application.confirmed (M4) → 노쇼 예방 D-1/D-0 알림 스케줄.
    this.bus.subscribe('application.confirmed', async (p) => {
      const applicationId = str(p['applicationId']);
      const userId = str(p['seniorId']);
      const jobId = strOrNull(p['jobId']);
      if (!applicationId || !userId) return;
      const startAt = await this.resolveJobStart(jobId, str(p['startAt']));
      await this.noshow.onConfirmed({ applicationId, userId, jobId, startAt });
    });

    // work.completed → 완료 +1 / 출근확인률 EWMA.
    this.bus.subscribe('work.completed', async (p) => {
      const userId = str(p['userId']) ?? str(p['seniorId']);
      if (!userId) return;
      await this.trust.onWorkCompleted(userId, num(p['verificationScore'] ?? p['score'], 1));
    });

    // attendance.no_show → 노쇼 +1 + attendance 위험 신호.
    this.bus.subscribe('attendance.no_show', async (p) => {
      const userId = str(p['userId']) ?? str(p['seniorId']);
      if (!userId) return;
      await this.trust.onNoShow(userId);
      await this.risk.raise({ userId, jobId: strOrNull(p['jobId']), reason: 'no_show' });
    });

    // application.cancelled → 취소/임박취소 카운트.
    this.bus.subscribe('application.cancelled', async (p) => {
      const userId = str(p['userId']) ?? str(p['seniorId']);
      if (!userId) return;
      await this.trust.onCancelled(userId, num(p['hoursToStart'], 999));
    });

    // mobility.boarding.result → 통근 성공률 EWMA.
    this.bus.subscribe('mobility.boarding.result', async (p) => {
      const userId = str(p['userId']) ?? str(p['seniorId']);
      if (!userId) return;
      await this.trust.onBoarding(userId, Boolean(p['success']));
    });

    // review.submitted → 상호평가 이동평균.
    this.bus.subscribe('review.submitted', async (p) => {
      const userId = str(p['userId']) ?? str(p['seniorId']);
      const rating = num(p['rating'], NaN);
      if (!userId || Number.isNaN(rating)) return;
      await this.trust.onReview(userId, rating);
    });

    this.logger.log('trust subscribers registered (6 topics)');
  }

  /** Job.workDate + startTime(HH:mm) → 시작 시각. 명시 startAt 우선, 실패 시 now+1d 폴백. */
  private async resolveJobStart(jobId: string | null, explicit?: string): Promise<Date> {
    if (explicit) {
      const d = new Date(explicit);
      if (!Number.isNaN(d.getTime())) return d;
    }
    if (jobId) {
      try {
        const job = await this.prisma.job.findUnique({
          where: { id: jobId },
          select: { workDate: true, startTime: true },
        });
        if (job) {
          const base = new Date(job.workDate);
          const [hh, mm] = (job.startTime ?? '09:00').split(':').map((x) => parseInt(x, 10));
          base.setHours(hh || 0, mm || 0, 0, 0);
          return base;
        }
      } catch {
        // DB 없음 → 폴백
      }
    }
    return new Date(Date.now() + 24 * 3600 * 1000);
  }
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}
function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}
function num(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}
