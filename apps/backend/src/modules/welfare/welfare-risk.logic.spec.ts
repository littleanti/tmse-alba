import { evaluateWelfareRisk } from './welfare-risk.logic';
import type { WelfareRuleRow } from './entities/welfare-rule.entity';

/**
 * 복지 위험 등급 테스트 (03_IMPL §M6.9).
 * 임계 비율·메시지·고지는 룰에서만 온다(하드코딩 없음). 등급 경계(>=)와 disclaimer 동봉 확인.
 */
const rule: WelfareRuleRow = {
  id: 'wil-v2',
  year: 2026,
  ruleKey: 'welfare_income_limit',
  thresholdValue: 1500000,
  formulaJson: {
    caution_ratio: 0.7,
    warn_ratio: 0.85,
    near_limit_ratio: 0.95,
    easy_messages: {
      safe: 'SAFE_MSG',
      caution: 'CAUTION_MSG',
      warn: 'WARN_MSG',
      near_limit: 'NEAR_MSG',
    },
    disclaimer: 'DISCLAIMER_TEXT',
  },
  sourceNote: null,
  ruleVersion: 2,
  effectiveFrom: '2026-01-01',
};

describe('evaluateWelfareRisk', () => {
  it('낮은 누적 → safe + disclaimer + ruleVersion', () => {
    const r = evaluateWelfareRisk(300000, rule); // ratio 0.2
    expect(r.level).toBe('safe');
    expect(r.easyMessage).toBe('SAFE_MSG');
    expect(r.disclaimer).toBe('DISCLAIMER_TEXT');
    expect(r.ruleVersion).toBe(2);
    expect(r.threshold).toBe(1500000);
  });

  it('경계 caution(ratio=0.7 정확) → caution', () => {
    expect(evaluateWelfareRisk(1050000, rule).level).toBe('caution'); // 0.7
  });

  it('warn 경계(ratio=0.85) → warn', () => {
    expect(evaluateWelfareRisk(1275000, rule).level).toBe('warn'); // 0.85
  });

  it('near_limit 임계 근접(ratio>=0.95) → near_limit + 메시지', () => {
    const r = evaluateWelfareRisk(1450000, rule); // 0.9666
    expect(r.level).toBe('near_limit');
    expect(r.easyMessage).toBe('NEAR_MSG');
  });

  it('threshold 부재 룰이면 예외(룰 필수)', () => {
    expect(() => evaluateWelfareRisk(100, { ...rule, thresholdValue: null })).toThrow();
  });
});
