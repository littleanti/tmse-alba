import { Logger } from '@nestjs/common';
import { WelfareRuleRepository } from './welfare-rule.repository';
import { RULE_KEYS } from './entities/welfare-rule.entity';

/**
 * WelfareRuleRepository 테스트 (03_IMPL §M6.3).
 * - DB 없는 환경: 시드 폴백으로 최신 버전 resolve.
 * - 연도 룰 부재: 직전 연도로 폴백 + warn 로그(03_IMPL §M6.9 "연도 룰 부재").
 */

// DB 조회는 항상 실패(throw)시켜 시드 폴백 경로를 강제(00_BUILD_CONTEXT §5).
function repoWithNoDb(): WelfareRuleRepository {
  const prisma = {
    welfareRule: {
      findFirst: async () => {
        throw new Error('no DB');
      },
    },
  } as any;
  return new WelfareRuleRepository(prisma);
}

describe('WelfareRuleRepository (시드 폴백)', () => {
  it('2026 daily_wage_withholding 최신 버전(v3) resolve', async () => {
    const repo = repoWithNoDb();
    const row = await repo.resolve(2026, RULE_KEYS.DAILY_WAGE_WITHHOLDING);
    expect(row).not.toBeNull();
    expect(row!.ruleVersion).toBe(3);
    expect((row!.formulaJson as any).daily_deduction).toBe(150000);
  });

  it('resolveRuleSet 은 세 룰을 모두 반환', async () => {
    const repo = repoWithNoDb();
    const set = await repo.resolveRuleSet(2026);
    expect(set).not.toBeNull();
    expect(set!.dailyWageWithholding.ruleKey).toBe(RULE_KEYS.DAILY_WAGE_WITHHOLDING);
    expect(set!.supportRatio.thresholdValue).toBe(0.6);
    expect(set!.employerShare.ruleVersion).toBe(1);
  });

  it('연도 룰 부재(2027) → 직전 연도(2026)로 폴백 + warn 로그', async () => {
    const repo = repoWithNoDb();
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const row = await repo.resolve(2027, RULE_KEYS.SUPPORT_RATIO);
    expect(row).not.toBeNull();
    expect(row!.year).toBe(2026); // 폴백 결과는 직전 연도 룰
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('알 수 없는 rule_key → 폴백 소진 후 null', async () => {
    const repo = repoWithNoDb();
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const row = await repo.resolve(2026, 'nonexistent_rule');
    expect(row).toBeNull();
    warn.mockRestore();
  });

  it('DB row 가 있으면 DB 우선(시드보다 우선)', async () => {
    const prisma = {
      welfareRule: {
        findFirst: async ({ where }: any) => {
          if (where.ruleKey === RULE_KEYS.SUPPORT_RATIO) {
            return {
              id: 'db-1',
              year: 2026,
              ruleKey: RULE_KEYS.SUPPORT_RATIO,
              thresholdValue: 0.42,
              formulaJson: {},
              sourceNote: 'db',
              ruleVersion: 99,
              effectiveFrom: new Date('2026-01-01'),
            };
          }
          return null;
        },
      },
    } as any;
    const repo = new WelfareRuleRepository(prisma);
    const row = await repo.resolve(2026, RULE_KEYS.SUPPORT_RATIO);
    expect(row!.ruleVersion).toBe(99);
    expect(row!.thresholdValue).toBe(0.42);
  });
});
