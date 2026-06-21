'use client';

import { useEffect, useState } from 'react';
import EmployerAuthFlow from '@/components/EmployerAuthFlow';
import BusinessProfileForm from '@/components/BusinessProfileForm';
import { isAuthenticated, clearTokens } from '@/lib/api';

/**
 * 구인자 PWA 홈 (M1).
 * 미인증 → 본인인증. 인증 후 → 사업자 정보 + 기본 작업지 핀.
 * 03_IMPL §M1.7.2 의 화면 흐름을 웹앱으로 구현.
 */
export default function HomePage() {
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setAuthed(isAuthenticated());
    setReady(true);
  }, []);

  function handleLogout() {
    clearTokens();
    setAuthed(false);
  }

  return (
    <main style={{ maxWidth: '44rem', margin: '0 auto', padding: '2rem 1.25rem' }}>
      <header style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.8rem', margin: '0 0 0.5rem' }}>틈새알바 구인자</h1>
        <p style={{ color: 'var(--muted)', margin: 0 }}>
          본인 인증 후 사업장 정보와 기본 작업지를 등록하세요.
        </p>
      </header>

      {!ready ? (
        <p role="status" aria-live="polite">
          준비 중입니다…
        </p>
      ) : authed ? (
        <>
          <BusinessProfileForm />
          <button
            type="button"
            className="btn secondary"
            style={{ marginTop: '1.5rem' }}
            onClick={handleLogout}
          >
            로그아웃
          </button>
        </>
      ) : (
        <EmployerAuthFlow onAuthed={() => setAuthed(true)} />
      )}
    </main>
  );
}
