import { isBlockReason, resolveRiskRule, RISK_RULES, FALLBACK_RULE } from './risk-rules';

/**
 * RISK_RULES 매핑 단위 테스트 (03_IMPL §M7.8 T11 영역).
 * reason → type/severity/auto_action 매핑 보존을 검증한다(규칙 변경 회귀 방지).
 */
describe('risk-rules (severity/auto_action 매핑)', () => {
  it('attendance no_show → block / rank_down', () => {
    expect(RISK_RULES.no_show).toEqual({
      type: 'attendance',
      severity: 'block',
      autoAction: 'rank_down',
    });
  });

  it('repeated_no_show → block_match', () => {
    expect(RISK_RULES.repeated_no_show.autoAction).toBe('block_match');
    expect(RISK_RULES.repeated_no_show.severity).toBe('block');
  });

  it('mobility 점수 미달/차단/미탑승 매핑', () => {
    expect(RISK_RULES.mobility_score_low).toEqual({
      type: 'mobility',
      severity: 'warn',
      autoAction: 'require_confirm',
    });
    expect(RISK_RULES.mobility_score_block.autoAction).toBe('block_match');
    expect(RISK_RULES.no_boarding_detected.autoAction).toBe('trigger_alt_search');
  });

  it('welfare 초과 → block_apply, 근접 → require_confirm', () => {
    expect(RISK_RULES.welfare_income_over_threshold.autoAction).toBe('block_apply');
    expect(RISK_RULES.welfare_income_over_threshold.severity).toBe('block');
    expect(RISK_RULES.welfare_income_near_threshold.autoAction).toBe('require_confirm');
  });

  it('safety: 고위험 warn→notify_user / block→block_match, 가족 알림 3종→notify_family', () => {
    expect(RISK_RULES.high_risk_work_warn).toEqual({
      type: 'safety',
      severity: 'warn',
      autoAction: 'notify_user',
    });
    expect(RISK_RULES.high_risk_work_block.autoAction).toBe('block_match');
    for (const r of ['family_departure', 'family_arrival', 'family_return_home'] as const) {
      expect(RISK_RULES[r]).toEqual({ type: 'safety', severity: 'info', autoAction: 'notify_family' });
    }
  });

  it('payout_failed → hold_payout', () => {
    expect(RISK_RULES.payout_failed.autoAction).toBe('hold_payout');
  });

  it('resolveRiskRule: 미등록 키 → 폴백(info/none)', () => {
    expect(resolveRiskRule('unknown_reason')).toEqual(FALLBACK_RULE);
    expect(resolveRiskRule('no_show').severity).toBe('block');
  });

  it('isBlockReason: block severity 규칙만 true', () => {
    expect(isBlockReason('no_show')).toBe(true);
    expect(isBlockReason('repeated_no_show')).toBe(true);
    expect(isBlockReason('mobility_score_low')).toBe(false);
    expect(isBlockReason('family_departure')).toBe(false);
  });
});
