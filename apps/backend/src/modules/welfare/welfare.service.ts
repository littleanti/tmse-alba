import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { WelfareRuleRepository } from './welfare-rule.repository';
import { RULE_KEYS } from './entities/welfare-rule.entity';
import { evaluateWelfareRisk } from './welfare-risk.logic';
import { INCOME_PORT, type IncomePort } from './ports/income.port';
import { type WelfarePort, type WelfareState } from './ports/welfare.port';

/**
 * WelfareService (03_IMPL §M6.9) — WelfarePort 구현.
 * 누적 소득(IncomePort) + welfare_income_limit 룰로 위험 등급을 산출한다.
 * 응답에 "자격 판정 아님" 고지와 적용 rule_version 을 항상 동봉한다(복지 안내 오해 리스크 대응).
 * 세율·임계값은 모두 룰에서만 온다(코드 하드코딩 금지).
 */
@Injectable()
export class WelfareService implements WelfarePort {
  constructor(
    private readonly ruleRepo: WelfareRuleRepository,
    private readonly audit: AuditService,
    @Inject(INCOME_PORT) private readonly income: IncomePort,
  ) {}

  async evaluate(seniorId: string, year: number): Promise<WelfareState> {
    const rule = await this.ruleRepo.resolve(year, RULE_KEYS.WELFARE_INCOME_LIMIT);
    if (!rule) {
      throw new UnprocessableEntityException(
        `welfare_income_limit rule not found for year ${year}`,
      );
    }

    const { grossSum } = await this.income.cumulative(seniorId, year);
    const risk = evaluateWelfareRisk(grossSum, rule);

    const state: WelfareState = {
      year,
      ruleKey: risk.ruleKey,
      ruleVersion: risk.ruleVersion,
      cumulativeIncome: grossSum,
      threshold: risk.threshold,
      level: risk.level,
      easyMessage: risk.easyMessage,
      disclaimer: risk.disclaimer,
    };

    // 복지 위험 알림(warn/near_limit)만 감사 기록(03_IMPL §M6.11 "복지 위험 알림").
    if (state.level === 'warn' || state.level === 'near_limit') {
      await this.audit.record(
        'welfare.risk_notified',
        'User',
        seniorId,
        { year, level: state.level, ruleVersion: state.ruleVersion, threshold: state.threshold },
        seniorId,
      );
    }

    return state;
  }
}
