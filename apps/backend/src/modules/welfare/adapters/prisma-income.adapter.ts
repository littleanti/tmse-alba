import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { type IncomePort, type CumulativeIncome } from '../ports/income.port';

function toNum(v: unknown): number {
  return typeof v === 'number' ? v : Number(v ?? 0);
}

/**
 * PrismaIncomeAdapter (03_IMPL §M6.9) — IncomePort 구현(지급 원장 직접 합산).
 * Welfare 모듈이 Payout 모듈에 의존하지 않도록 payout 테이블을 직접 읽는다(공유 스키마).
 * 누적 소득은 보수적으로 paid/requested/retrying(예정 포함)을 합산한다(held/failed 제외).
 */
@Injectable()
export class PrismaIncomeAdapter implements IncomePort {
  constructor(private readonly prisma: PrismaService) {}

  async cumulative(seniorId: string, year: number): Promise<CumulativeIncome> {
    const start = new Date(Date.UTC(year, 0, 1));
    const end = new Date(Date.UTC(year + 1, 0, 1));
    const rows = (await this.prisma.payout.findMany({
      where: {
        seniorId,
        status: { in: ['paid', 'requested', 'retrying'] },
        workDate: { gte: start, lt: end },
      },
    })) as unknown as { gross: unknown; net: unknown }[];

    let grossSum = 0;
    let netSum = 0;
    for (const r of rows) {
      grossSum += toNum(r.gross);
      netSum += toNum(r.net);
    }
    return { year, grossSum, netSum };
  }
}
