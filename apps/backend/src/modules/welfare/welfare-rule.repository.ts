import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RULE_KEYS, type WelfareRuleRow } from './entities/welfare-rule.entity';
import { WELFARE_RULE_SEED, type SeedRule } from './welfare-rule.seed';

/** 지급 계산에 필요한 룰 묶음(03_IMPL §M6.4 PayoutRuleSet). */
export interface PayoutRuleSet {
  dailyWageWithholding: WelfareRuleRow;
  supportRatio: WelfareRuleRow;
  employerShare: WelfareRuleRow;
}

/** 연도 룰 부재 시 폴백 최대 소급 연수(직전 N개 연도까지 탐색). */
const MAX_FALLBACK_YEARS = 5;

function seedToRow(s: SeedRule): WelfareRuleRow {
  return {
    id: `seed:${s.year}:${s.ruleKey}:${s.ruleVersion}`,
    year: s.year,
    ruleKey: s.ruleKey,
    thresholdValue: s.thresholdValue,
    formulaJson: s.formulaJson,
    sourceNote: s.sourceNote,
    ruleVersion: s.ruleVersion,
    effectiveFrom: s.effectiveFrom,
  };
}

function toNum(v: unknown): number | null {
  if (v == null) return null;
  return typeof v === 'number' ? v : Number(v);
}

/**
 * WelfareRuleRepository (03_IMPL §M6.3) — 룰 로더.
 * resolve(year, rule_key) 는 해당 연도 최신 rule_version 을 반환한다.
 * 연도 룰 부재 시 폴백 정책: 직전 연도로 소급하며 warn 로그를 남긴다(03_IMPL §M6.3, §M6.9 "연도 룰 부재").
 *
 * DB(welfare_rule) 가 우선이며, DB 가 없거나 조회 실패 시 WELFARE_RULE_SEED 메모리 시드로 폴백한다
 * (00_BUILD_CONTEXT §5: DB 없는 환경에서 결정적 동작 보장). 어느 경로든 세율·금액은 룰에서만 온다.
 */
@Injectable()
export class WelfareRuleRepository {
  private readonly logger = new Logger(WelfareRuleRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * (year, rule_key) 의 최신 버전 룰을 반환. 해당 연도 부재 시 직전 연도로 폴백(warn).
   * 끝까지 못 찾으면 null.
   */
  async resolve(year: number, ruleKey: string): Promise<WelfareRuleRow | null> {
    for (let y = year, hops = 0; hops <= MAX_FALLBACK_YEARS; y--, hops++) {
      const row = await this.resolveExactYear(y, ruleKey);
      if (row) {
        if (y !== year) {
          this.logger.warn(
            `welfare_rule 연도 룰 부재: year=${year} rule_key=${ruleKey} → 폴백 year=${y} version=${row.ruleVersion}`,
          );
        }
        return row;
      }
    }
    this.logger.warn(`welfare_rule 미발견(폴백 소진): year=${year} rule_key=${ruleKey}`);
    return null;
  }

  /** 정확히 해당 연도의 최신 버전(없으면 null). DB → 시드 순으로 조회. */
  private async resolveExactYear(year: number, ruleKey: string): Promise<WelfareRuleRow | null> {
    const fromDb = await this.fromDb(year, ruleKey);
    if (fromDb) return fromDb;
    return this.fromSeed(year, ruleKey);
  }

  private async fromDb(year: number, ruleKey: string): Promise<WelfareRuleRow | null> {
    try {
      const row = (await this.prisma.welfareRule.findFirst({
        where: { year, ruleKey },
        orderBy: { ruleVersion: 'desc' },
      })) as unknown as {
        id: string;
        year: number;
        ruleKey: string;
        thresholdValue: unknown;
        formulaJson: unknown;
        sourceNote: string | null;
        ruleVersion: number;
        effectiveFrom: Date | string;
      } | null;
      if (!row) return null;
      return {
        id: row.id,
        year: row.year,
        ruleKey: row.ruleKey,
        thresholdValue: toNum(row.thresholdValue),
        formulaJson: (row.formulaJson ?? {}) as Record<string, unknown>,
        sourceNote: row.sourceNote,
        ruleVersion: row.ruleVersion,
        effectiveFrom:
          row.effectiveFrom instanceof Date
            ? row.effectiveFrom.toISOString().slice(0, 10)
            : String(row.effectiveFrom),
      };
    } catch (err) {
      // DB 없음/조회 실패 → 시드 폴백 경로로 넘어간다(부트/요청이 깨지지 않게 흡수).
      this.logger.debug(
        `welfare_rule DB 조회 실패(시드 폴백): ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  private fromSeed(year: number, ruleKey: string): WelfareRuleRow | null {
    const candidates = WELFARE_RULE_SEED.filter((s) => s.year === year && s.ruleKey === ruleKey);
    if (candidates.length === 0) return null;
    const latest = candidates.reduce((a, b) => (b.ruleVersion > a.ruleVersion ? b : a));
    return seedToRow(latest);
  }

  /**
   * 지급 계산용 룰 묶음 resolve(03_IMPL §M6.5 service). 필수 룰 중 하나라도 없으면 null
   * (호출부에서 422 UnprocessableEntity 로 변환).
   */
  async resolveRuleSet(year: number): Promise<PayoutRuleSet | null> {
    const [dailyWageWithholding, supportRatio, employerShare] = await Promise.all([
      this.resolve(year, RULE_KEYS.DAILY_WAGE_WITHHOLDING),
      this.resolve(year, RULE_KEYS.SUPPORT_RATIO),
      this.resolve(year, RULE_KEYS.EMPLOYER_SHARE),
    ]);
    if (!dailyWageWithholding || !supportRatio || !employerShare) return null;
    return { dailyWageWithholding, supportRatio, employerShare };
  }
}
