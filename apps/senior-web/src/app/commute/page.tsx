'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import CommuteFlow from '@/components/CommuteFlow';
import { isAuthenticated } from '@/lib/api';
import { restoreA11y } from '@/lib/a11y';

/**
 * 시니어 통근·출근 페이지 (M5, 03_IMPL §M5.7.1).
 * 미인증이면 홈으로 돌아가 본인인증을 먼저 하도록 안내한다.
 */
export default function CommutePage() {
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    restoreA11y();
    setAuthed(isAuthenticated());
    setReady(true);
  }, []);

  return (
    <main style={{ maxWidth: '40rem', margin: '0 auto', padding: '2rem 1.25rem' }}>
      <header style={{ marginBottom: '1.5rem' }}>
        <Link
          href="/"
          className="touch-btn secondary"
          style={{ minHeight: '3.5rem', fontSize: '1.2rem', marginBottom: '1rem' }}
        >
          ← 처음으로
        </Link>
        <h1 style={{ fontSize: '1.9rem', margin: '0.5rem 0 0' }}>통근·출근</h1>
      </header>

      {!ready ? (
        <p role="status" aria-live="polite" style={{ fontSize: '1.3rem' }}>
          준비 중입니다…
        </p>
      ) : authed ? (
        <Suspense fallback={null}>
          <CommuteFlow />
        </Suspense>
      ) : (
        <div className="panel">
          <p style={{ fontSize: '1.3rem', margin: '0 0 1rem' }}>
            먼저 본인인증이 필요합니다.
          </p>
          <Link href="/" className="touch-btn">
            처음으로 가서 인증하기
          </Link>
        </div>
      )}
    </main>
  );
}
