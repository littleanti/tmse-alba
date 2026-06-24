'use client';

import { useEffect, useRef, useState } from 'react';
import { requestOtp, verifyOtp, ApiError } from '@/lib/api';

/** 입력 중 휴대폰 번호 자동 하이픈(3-4-4, 최대 11자리). 숫자만 추출 후 포맷. */
function formatPhone(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}

type Step = 'phone' | 'code';

/**
 * 시니어 본인인증 흐름 (03_IMPL §M1.7.1):
 *   1) PhoneInputScreen — 전화번호 입력 → "인증번호 받기"
 *   2) OtpVerifyScreen — 6자리 코드 입력/검증 → 토큰 발급
 *
 * 접근성: 큰 입력 칸, ARIA live 안내, 자동 포커스, 남은 시간 안내.
 * Mock 백엔드 고정코드는 000000 (개발).
 */
export default function AuthFlow({ onAuthed }: { onAuthed: () => void }) {
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [requestId, setRequestId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [remaining, setRemaining] = useState(0);

  const codeRef = useRef<HTMLInputElement | null>(null);

  // 남은 시간 카운트다운
  useEffect(() => {
    if (step !== 'code' || remaining <= 0) return;
    const t = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(t);
  }, [step, remaining]);

  // 코드 단계 진입 시 자동 포커스
  useEffect(() => {
    if (step === 'code') codeRef.current?.focus();
  }, [step]);

  function normalizedPhoneValid(): boolean {
    const digits = phone.replace(/\D/g, '');
    return digits.length >= 9 && digits.length <= 11;
  }

  async function handleRequestOtp() {
    setError('');
    if (!normalizedPhoneValid()) {
      setError('전화번호를 정확히 입력해 주세요. (예: 010-1234-5678)');
      return;
    }
    setBusy(true);
    try {
      const res = await requestOtp(phone.trim(), 'senior');
      setRequestId(res.requestId);
      setRemaining(res.expiresInSec);
      setStep('code');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '인증번호 발송에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify() {
    setError('');
    if (!/^\d{6}$/.test(code)) {
      setError('인증번호 6자리를 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      await verifyOtp(requestId, code);
      onAuthed();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '인증에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  }

  if (step === 'phone') {
    return (
      <section aria-labelledby="phone-heading">
        <h2 id="phone-heading" style={{ fontSize: '1.6rem' }}>
          본인 확인
        </h2>
        <div className="field">
          <label className="field-label" htmlFor="phone">
            휴대폰 번호
          </label>
          <p className="field-hint">번호를 누르면 인증번호 문자를 보내드립니다.</p>
          <input
            id="phone"
            className="text-input"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="010-1234-5678"
            value={phone}
            onChange={(e) => setPhone(formatPhone(e.target.value))}
            aria-describedby="phone-error"
          />
        </div>

        <button
          type="button"
          className="touch-btn"
          onClick={handleRequestOtp}
          disabled={busy}
          aria-busy={busy}
        >
          {busy ? '보내는 중…' : '인증번호 받기'}
        </button>

        <p id="phone-error" role="alert" aria-live="assertive" className="status-err"
           style={{ minHeight: '1.5rem', fontSize: '1.2rem', fontWeight: 600, marginTop: '1rem' }}>
          {error}
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="code-heading">
      <h2 id="code-heading" style={{ fontSize: '1.6rem' }}>
        인증번호 입력
      </h2>
      <div className="field">
        <label className="field-label" htmlFor="otp">
          문자로 받은 6자리 숫자
        </label>
        <p className="field-hint">
          {phone} 번호로 보냈습니다. (개발용 고정코드: 000000)
        </p>
        <input
          id="otp"
          ref={codeRef}
          className="otp-input"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="● ● ● ● ● ●"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          aria-describedby="otp-status otp-error"
        />
      </div>

      <p
        id="otp-status"
        aria-live="polite"
        style={{
          textAlign: 'center',
          fontSize: '1.1rem',
          fontWeight: 700,
          color: remaining > 0 ? 'var(--warn)' : 'var(--err)',
          margin: '0.5rem 0 1.25rem',
        }}
      >
        {remaining > 0
          ? `남은 시간 ${Math.floor(remaining / 60)}분 ${remaining % 60}초`
          : '인증번호가 만료되었습니다. 다시 받아 주세요.'}
      </p>

      <button
        type="button"
        className="touch-btn"
        onClick={handleVerify}
        disabled={busy || remaining <= 0}
        aria-busy={busy}
      >
        {busy ? '확인하는 중…' : '인증하고 시작하기'}
      </button>

      <button
        type="button"
        className="touch-btn secondary"
        style={{ marginTop: '0.75rem' }}
        onClick={handleRequestOtp}
        disabled={busy}
      >
        인증번호 다시 받기
      </button>

      <p id="otp-error" role="alert" aria-live="assertive" className="status-err"
         style={{ minHeight: '1.5rem', fontSize: '1.2rem', fontWeight: 600, marginTop: '1rem' }}>
        {error}
      </p>
    </section>
  );
}
