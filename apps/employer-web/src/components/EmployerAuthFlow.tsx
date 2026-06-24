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
 * 구인자 본인인증 (03_IMPL §M1.7.2 EmployerOtpScreen).
 * 시니어 앱과 동일한 OTP 흐름(표준 글꼴). role=employer 로 가입.
 */
export default function EmployerAuthFlow({ onAuthed }: { onAuthed: () => void }) {
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [requestId, setRequestId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [remaining, setRemaining] = useState(0);
  const codeRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (step !== 'code' || remaining <= 0) return;
    const t = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(t);
  }, [step, remaining]);

  useEffect(() => {
    if (step === 'code') codeRef.current?.focus();
  }, [step]);

  function phoneValid() {
    const digits = phone.replace(/\D/g, '');
    return digits.length >= 9 && digits.length <= 11;
  }

  async function handleRequest() {
    setError('');
    if (!phoneValid()) {
      setError('전화번호를 정확히 입력해 주세요. (예: 010-1234-5678)');
      return;
    }
    setBusy(true);
    try {
      const res = await requestOtp(phone.trim(), 'employer');
      setRequestId(res.requestId);
      setRemaining(res.expiresInSec);
      setStep('code');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '인증번호 발송 실패');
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
      setError(err instanceof ApiError ? err.message : '인증 실패');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="auth-heading">
      <h2 id="auth-heading" style={{ marginTop: 0, fontSize: '1.3rem' }}>
        본인 인증
      </h2>

      {step === 'phone' ? (
        <>
          <div className="field">
            <label className="field-label" htmlFor="phone">
              휴대폰 번호
            </label>
            <input
              id="phone"
              className="text-input"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              placeholder="010-1234-5678"
              value={phone}
              onChange={(e) => setPhone(formatPhone(e.target.value))}
            />
          </div>
          <button type="button" className="btn" onClick={handleRequest} disabled={busy} aria-busy={busy}>
            {busy ? '보내는 중…' : '인증번호 받기'}
          </button>
        </>
      ) : (
        <>
          <div className="field">
            <label className="field-label" htmlFor="otp">
              인증번호 6자리
            </label>
            <p className="field-hint">{phone} 로 전송 (개발용 고정코드 000000)</p>
            <input
              id="otp"
              ref={codeRef}
              className="otp-input"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
          </div>
          <p className="field-hint" aria-live="polite">
            {remaining > 0
              ? `남은 시간 ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`
              : '만료됨 — 다시 받아 주세요.'}
          </p>
          <button
            type="button"
            className="btn"
            onClick={handleVerify}
            disabled={busy || remaining <= 0}
            aria-busy={busy}
          >
            {busy ? '확인 중…' : '인증 완료'}
          </button>
          <button
            type="button"
            className="btn secondary"
            style={{ marginTop: '0.5rem' }}
            onClick={handleRequest}
            disabled={busy}
          >
            다시 받기
          </button>
        </>
      )}

      <p role="alert" aria-live="assertive" className="status-err" style={{ minHeight: '1.2rem', marginTop: '0.75rem' }}>
        {error}
      </p>
    </section>
  );
}
