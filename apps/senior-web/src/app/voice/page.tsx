'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import VoiceCapture from '@/components/VoiceCapture';
import { isAuthenticated } from '@/lib/api';
import { restoreA11y } from '@/lib/a11y';

/**
 * M3 음성 접수 화면 라우트 (/voice).
 * 인증된 시니어만 사용. 미인증 시 홈으로 안내.
 */
export default function VoicePage() {
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    restoreA11y();
    setAuthed(isAuthenticated());
    setReady(true);
  }, []);

  return (
    <main style={{ maxWidth: '40rem', margin: '0 auto', padding: '1.5rem 1.25rem' }}>
      <p style={{ marginBottom: '1rem' }}>
        <Link href="/" className="touch-btn secondary" style={{ width: 'auto', display: 'inline-flex' }}>
          ← 처음으로
        </Link>
      </p>

      {!ready ? (
        <p role="status" aria-live="polite" style={{ fontSize: '1.3rem' }}>
          준비 중입니다…
        </p>
      ) : authed ? (
        <VoiceCapture />
      ) : (
        <div className="panel">
          <p style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: 0 }}>
            먼저 본인인증이 필요합니다.
          </p>
          <Link href="/" className="touch-btn">
            본인인증 하러 가기
          </Link>
        </div>
      )}
    </main>
  );
}
