'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AuthFlow from '@/components/AuthFlow';
import SeniorProfileForm from '@/components/SeniorProfileForm';
import HealthButton from '@/components/HealthButton';
import { isAuthenticated, clearTokens } from '@/lib/api';
import { restoreA11y } from '@/lib/a11y';

/**
 * 시니어 PWA 홈 (M1).
 * 미인증 → 본인인증(AuthFlow). 인증 후 → 프로필 설정(SeniorProfileForm).
 * 03_IMPL §M1.7.1 의 화면 흐름을 웹앱으로 구현.
 */
export default function HomePage() {
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    restoreA11y(); // 저장된 글꼴배율/고대비 재적용
    setAuthed(isAuthenticated());
    setReady(true);
  }, []);

  function handleLogout() {
    clearTokens();
    setAuthed(false);
  }

  return (
    <main style={{ maxWidth: '40rem', margin: '0 auto', padding: '2rem 1.25rem' }}>
      <header style={{ marginBottom: '2rem' }}>
        <h1 style={{ fontSize: '2rem', margin: '0 0 0.5rem' }}>틈새알바</h1>
        <p style={{ fontSize: '1.2rem', color: 'var(--muted)', margin: 0 }}>
          쉽고 가까운 일자리를 찾아드립니다.
        </p>
      </header>

      {!ready ? (
        <p role="status" aria-live="polite" style={{ fontSize: '1.3rem' }}>
          준비 중입니다…
        </p>
      ) : authed ? (
        <>
          <section aria-labelledby="voice-cta-heading" style={{ marginBottom: '2.5rem' }}>
            <h2 id="voice-cta-heading" style={{ fontSize: '1.6rem' }}>
              일자리 찾기
            </h2>
            <Link
              href="/voice"
              className="touch-btn"
              style={{ minHeight: '5rem', fontSize: '1.6rem' }}
            >
              🎙️ 말로 일자리 찾기
            </Link>
            <Link
              href="/match"
              className="touch-btn secondary"
              style={{ minHeight: '5rem', fontSize: '1.6rem', marginTop: '1rem' }}
            >
              🔎 골라서 일자리 찾기
            </Link>
            <Link
              href="/commute"
              className="touch-btn secondary"
              style={{ minHeight: '5rem', fontSize: '1.6rem', marginTop: '1rem' }}
            >
              🚌 통근·출근 (탑승 QR)
            </Link>
            <Link
              href="/wallet"
              className="touch-btn secondary"
              style={{ minHeight: '5rem', fontSize: '1.6rem', marginTop: '1rem' }}
            >
              💰 지급·복지 (내 지갑)
            </Link>
          </section>

          <section aria-labelledby="profile-heading">
            <h2 id="profile-heading" style={{ fontSize: '1.6rem' }}>
              내 설정
            </h2>
            <SeniorProfileForm />
          </section>
          <button
            type="button"
            className="touch-btn secondary"
            style={{ marginTop: '2rem' }}
            onClick={handleLogout}
          >
            로그아웃
          </button>
        </>
      ) : (
        <AuthFlow onAuthed={() => setAuthed(true)} />
      )}

      <section aria-labelledby="connect-heading" style={{ marginTop: '2.5rem' }}>
        <h2 id="connect-heading" style={{ fontSize: '1.3rem' }}>
          서버 상태
        </h2>
        <HealthButton />
      </section>
    </main>
  );
}
