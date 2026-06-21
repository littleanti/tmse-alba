import {
  isAlertable,
  isAutomationFailureType,
  isRetryableCause,
  normalizeCauseKey,
} from './failure-classifier';

describe('failure-classifier (03_IMPL §M9.5/§M9.7)', () => {
  it('5종 유형만 유효', () => {
    for (const t of ['stt', 'mobility', 'attendance', 'payout', 'welfare']) {
      expect(isAutomationFailureType(t)).toBe(true);
    }
    expect(isAutomationFailureType('unknown')).toBe(false);
  });

  it('cause_key 정규화: 공백/대소문자/특수문자 평탄화', () => {
    expect(normalizeCauseKey('payout', 'PG timeout')).toBe('payout.pg_timeout');
    expect(normalizeCauseKey('payout', 'Account Invalid!')).toBe('payout.account_invalid');
    expect(normalizeCauseKey('stt', '   ')).toBe('stt.unknown');
  });

  it('비재시도성 원인(계좌오류 등)은 retryable=false (T-5)', () => {
    expect(isRetryableCause('payout.account_invalid')).toBe(false);
    expect(isRetryableCause('payout.kyc_failed')).toBe(false);
    expect(isRetryableCause('payout.pg_timeout')).toBe(true);
    expect(isRetryableCause('stt.low_confidence')).toBe(true);
  });

  it('알림 대상: 지급은 항상, 그 외는 외부API/알림 원인만', () => {
    expect(isAlertable('payout', 'payout.pg_timeout')).toBe(true);
    expect(isAlertable('mobility', 'mobility.ext_api_down')).toBe(true);
    expect(isAlertable('stt', 'stt.low_confidence')).toBe(false);
  });
});
