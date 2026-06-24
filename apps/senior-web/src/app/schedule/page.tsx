'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import ScheduleList from '@/components/ScheduleList';
import { isAuthenticated } from '@/lib/api';
import { restoreA11y, getStoredHighContrast } from '@/lib/a11y';

/**
 * 시니어 내 일정 페이지 (/schedule).
 * 내 신청/확정 현황을 목록으로 보여주고, 확정 건은 통근·출근으로 바로 진입.
 * 미인증이면 홈으로 돌아가 본인인증을 먼저 하도록 안내한다.
 */
export default function SchedulePage() {
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);
  const [ttsOn, setTtsOn] = useState(false);

  useEffect(() => {
    restoreA11y();
    setAuthed(isAuthenticated());
    // TTS 설정은 프로필 동기화 전까지 보수적으로 off(고대비 등 a11y 는 restoreA11y 가 처리).
    setTtsOn(getStoredHighContrast());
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
        <h1 style={{ fontSize: '1.9rem', margin: '0.5rem 0 0' }}>내 일정</h1>
        <p style={{ fontSize: '1.05rem', color: 'var(--faint)', margin: '0.4rem 0 0' }}>
          확정된 일을 눌러 바로 출근하세요
        </p>
      </header>

      {!ready ? (
        <p role="status" aria-live="polite" style={{ fontSize: '1.3rem' }}>
          준비 중입니다…
        </p>
      ) : authed ? (
        <ScheduleList ttsEnabled={ttsOn} />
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
