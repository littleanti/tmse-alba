import { UnprocessableEntityException } from '@nestjs/common';
import { WelfareService } from './welfare.service';
import { WelfareRuleRepository } from './welfare-rule.repository';
import type { IncomePort } from './ports/income.port';

/**
 * WelfareService 테스트 (03_IMPL §M6.9).
 * 누적 소득 + 룰로 위험 등급 산출, disclaimer/ruleVersion 동봉, warn/near_limit 시 audit.
 */
function buildService(grossSum: number) {
  const ruleRepo = new WelfareRuleRepository({
    welfareRule: {
      findFirst: async () => {
        throw new Error('no DB');
      },
    },
  } as any); // 시드 폴백(2026 welfare_income_limit threshold=1,500,000)
  const audit = { record: jest.fn(async () => {}) };
  const income: IncomePort = {
    cumulative: jest.fn(async (_s: string, year: number) => ({ year, grossSum, netSum: grossSum })),
  };
  const service = new WelfareService(ruleRepo, audit as any, income);
  return { service, audit, income };
}

describe('WelfareService.evaluate', () => {
  it('낮은 소득 → safe, disclaimer/ruleVersion 동봉, audit 미기록', async () => {
    const { service, audit } = buildService(300000);
    const state = await service.evaluate('senior-1', 2026);
    expect(state.level).toBe('safe');
    expect(state.threshold).toBe(1500000);
    expect(state.ruleVersion).toBe(2);
    expect(state.disclaimer).toContain('자격을 판정하지 않습니다');
    expect(audit.record).not.toHaveBeenCalled(); // safe 는 알림 기록 안 함
  });

  it('임계 근접 → near_limit + 위험 알림 audit 기록', async () => {
    const { service, audit } = buildService(1450000); // ratio 0.966
    const state = await service.evaluate('senior-1', 2026);
    expect(state.level).toBe('near_limit');
    expect(state.cumulativeIncome).toBe(1450000);
    expect(audit.record).toHaveBeenCalledWith(
      'welfare.risk_notified',
      'User',
      'senior-1',
      expect.objectContaining({ level: 'near_limit', ruleVersion: 2 }),
      'senior-1',
    );
  });

  it('룰 부재 연도(소급 소진) → 422', async () => {
    const { service } = buildService(100);
    await expect(service.evaluate('senior-1', 1990)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
  });
});
