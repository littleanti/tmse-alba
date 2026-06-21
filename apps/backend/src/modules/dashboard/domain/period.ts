/**
 * 기간(Period) 도메인 타입 + 순수 헬퍼 (03_IMPL §M8.6).
 * 집계 스코프의 기간 경계를 결정한다. 월/일 경계 귀속(말일 23:59 / 익월 00:00)은
 * [start, end) 반열림 구간으로 처리한다(테스트 §M8.11 "월 경계 데이터 분류").
 *
 * 이 환경(DB 없음)에서도 단위 테스트되도록 Prisma/NestJS 비의존 순수 모듈로 둔다.
 */

export type PeriodType = 'realtime' | 'daily' | 'monthly' | 'quarterly';

export interface Period {
  type: PeriodType;
  start: Date;
  end: Date;
}

/** 어떤 시각이 [start, end) 반열림 구간(기간 귀속 규칙)에 속하는가. */
export function withinPeriod(at: Date, period: Period): boolean {
  const t = at.getTime();
  return t >= period.start.getTime() && t < period.end.getTime();
}

/** 'YYYY-MM-DD' (UTC 기준). 캐시 키/스냅샷 periodKey 산출에 사용. */
export function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** 캐시/스냅샷 조회용 안정적 periodKey. */
export function periodKey(period: Period): string {
  switch (period.type) {
    case 'monthly': {
      const y = period.start.getUTCFullYear();
      const m = String(period.start.getUTCMonth() + 1).padStart(2, '0');
      return `${y}-${m}`;
    }
    case 'quarterly': {
      const y = period.start.getUTCFullYear();
      const q = Math.floor(period.start.getUTCMonth() / 3) + 1;
      return `${y}-Q${q}`;
    }
    default:
      return ymd(period.start);
  }
}

/** 하루(00:00:00 ~ 익일 00:00:00, 반열림) 기간. realtime/daily 공용 경계. */
export function dayPeriod(date: Date, type: 'realtime' | 'daily' = 'daily'): Period {
  const start = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0),
  );
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { type, start, end };
}

/** 월(1일 00:00 ~ 익월 1일 00:00, 반열림) 기간. */
export function monthPeriod(year: number, month1to12: number): Period {
  const start = new Date(Date.UTC(year, month1to12 - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month1to12, 1, 0, 0, 0, 0));
  return { type: 'monthly', start, end };
}

/** 분기(quarter 1~4) 기간. */
export function quarterPeriod(year: number, quarter1to4: number): Period {
  const startMonth = (quarter1to4 - 1) * 3;
  const start = new Date(Date.UTC(year, startMonth, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, startMonth + 3, 1, 0, 0, 0, 0));
  return { type: 'quarterly', start, end };
}
