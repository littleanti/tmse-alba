import { Module } from '@nestjs/common';
import { WelfareController } from './welfare.controller';
import { WelfareService } from './welfare.service';
import { WelfareRuleRepository } from './welfare-rule.repository';
import { WELFARE_PORT } from './ports/welfare.port';
import { INCOME_PORT } from './ports/income.port';
import { PrismaIncomeAdapter } from './adapters/prisma-income.adapter';

/**
 * WelfareModule — Welfare/Compliance (M6, 03_IMPL §M6).
 *
 * 소유: WelfareRule 룰 테이블·로더·복지 위험 평가. 본 마일스톤이 WelfarePort 인터페이스와
 * 룰 테이블을 소유한다(M7 에서 심화). 세율·임계값은 모두 WelfareRule 에서만 온다(하드코딩 금지).
 *
 * - WelfareRuleRepository: PayoutModule 이 재사용하도록 export(룰 단일 출처 공유).
 * - INCOME_PORT → PrismaIncomeAdapter: payout 원장 직접 합산(Payout 모듈 비의존, 순환 회피).
 * - WELFARE_PORT → WelfareService: M7 TrustModule 등에서 위험 평가를 주입받을 수 있게 export.
 */
@Module({
  controllers: [WelfareController],
  providers: [
    WelfareService,
    WelfareRuleRepository,
    { provide: INCOME_PORT, useClass: PrismaIncomeAdapter },
    { provide: WELFARE_PORT, useExisting: WelfareService },
  ],
  exports: [WelfareRuleRepository, WelfareService, WELFARE_PORT],
})
export class WelfareModule {}
