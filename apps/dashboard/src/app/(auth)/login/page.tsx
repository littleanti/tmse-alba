'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { requestOtp, verifyOtp, ApiError } from '@/lib/api';

/** 입력 중 휴대폰 번호 자동 하이픈(3-4-4, 최대 11자리). 숫자만 추출 후 포맷. */
function formatPhone(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}

/**
 * agency_admin 로그인 (M1 JWT 연동, 03_IMPL §M1.4).
 * OTP 발송(/auth/otp role=agency_admin) → 검증(/auth/verify) → 토큰 저장 → /dashboard.
 * Mock 백엔드 고정코드 000000. 검증 후 역할이 agency_admin 이 아니면 거부.
 */
export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [requestId, setRequestId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleRequest(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (phone.replace(/\D/g, '').length < 9) {
      setError('휴대폰 번호를 정확히 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const res = await requestOtp(phone.trim());
      setRequestId(res.requestId);
      setStep('code');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '인증번호 발송 실패');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^\d{6}$/.test(code)) {
      setError('인증번호 6자리를 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const res = await verifyOtp(requestId, code);
      if (res.user.role !== 'agency_admin') {
        setError('기관 담당자 계정만 접속할 수 있습니다.');
        setBusy(false);
        return;
      }
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '인증 실패');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '1.5rem' }}>
      <section className="panel" style={{ width: '100%', maxWidth: 400 }}>
        <h1 style={{ marginTop: 0, fontSize: '1.5rem' }}>틈새알바 기관 관제</h1>
        <p className="muted" style={{ marginTop: 0 }}>
          기관 담당자(agency_admin) 로그인 — 휴대폰 인증
        </p>

        {step === 'phone' ? (
          <form onSubmit={handleRequest}>
            <label htmlFor="phone" style={{ display: 'block', marginBottom: 4 }}>
              담당자 휴대폰 번호
            </label>
            <input
              id="phone"
              className="input"
              style={{ width: '100%' }}
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              placeholder="010-1234-5678"
              value={phone}
              onChange={(e) => setPhone(formatPhone(e.target.value))}
            />
            <button type="submit" className="btn" style={{ width: '100%', marginTop: 16 }} disabled={busy}>
              {busy ? '보내는 중…' : '인증번호 받기'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerify}>
            <label htmlFor="otp" style={{ display: 'block', marginBottom: 4 }}>
              인증번호 6자리 (개발용 고정코드 000000)
            </label>
            <input
              id="otp"
              className="input"
              style={{ width: '100%', letterSpacing: '0.3em' }}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            <button type="submit" className="btn" style={{ width: '100%', marginTop: 16 }} disabled={busy}>
              {busy ? '확인 중…' : '인증하고 시작하기'}
            </button>
            <button
              type="button"
              className="btn secondary"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => setStep('phone')}
              disabled={busy}
            >
              번호 다시 입력
            </button>
          </form>
        )}

        <p className="status-err" role="alert" aria-live="assertive" style={{ minHeight: '1.4rem', marginTop: 14, fontWeight: 600 }}>
          {error}
        </p>
      </section>
    </main>
  );
}
