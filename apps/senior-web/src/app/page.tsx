'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AuthFlow from '@/components/AuthFlow';
import SeniorProfileForm from '@/components/SeniorProfileForm';
import HealthButton from '@/components/HealthButton';
import ConfirmModal from '@/components/ConfirmModal';
import { isAuthenticated, clearTokens } from '@/lib/api';
import { restoreA11y } from '@/lib/a11y';

/**
 * 시니어 PWA 홈 (M1, 방향 A 리디자인).
 * 미인증 → 본인인증(AuthFlow). 인증 후 → 허브-앤-스포크:
 *   녹색 인사 헤더 + 큰 🎙️ 말로 찾기 CTA + 리스트 행(🔎🚌💰📋) + 내 설정/로그아웃.
 * 로그아웃은 확인 모달을 거쳐 실행(오터치 방지). 03_IMPL §M1.7.1 화면 흐름.
 */
export default function HomePage() {
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);

  useEffect(() => {
    restoreA11y(); // 저장된 글꼴배율/고대비 재적용
    setAuthed(isAuthenticated());
    setReady(true);
  }, []);

  function handleLogout() {
    clearTokens();
    setLogoutOpen(false);
    setSettingsOpen(false);
    setAuthed(false);
  }

  return (
    <main style={{ maxWidth: '40rem', margin: '0 auto', padding: '1.5rem 1.25rem 3rem' }}>
      {!ready ? (
        <p role="status" aria-live="polite" style={{ fontSize: '1.3rem' }}>
          준비 중입니다…
        </p>
      ) : authed ? (
        <>
          <header className="home-hero">
            <p className="home-hero-brand">틈새알바</p>
            <h1 className="home-hero-greeting">
              안녕하세요,
              <br />
              오늘 일자리 찾아드릴게요
            </h1>
          </header>

          <nav
            aria-label="주요 기능"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
              margin: '1.25rem 0 1.5rem',
            }}
          >
            <Link href="/voice" className="home-cta">
              <span className="home-cta-icon" aria-hidden="true">
                🎙️
              </span>
              <span className="home-cta-text">
                <span className="home-cta-title">말로 일자리 찾기</span>
                <span className="home-cta-sub">버튼 누르고 말하면 끝이에요</span>
              </span>
            </Link>

            <Link href="/match" className="home-row">
              <span className="home-row-icon" aria-hidden="true">
                🔎
              </span>
              <span className="home-row-label">골라서 일자리 찾기</span>
              <span className="home-row-chevron" aria-hidden="true">
                ›
              </span>
            </Link>

            <Link href="/commute" className="home-row">
              <span className="home-row-icon" aria-hidden="true">
                🚌
              </span>
              <span className="home-row-label">통근·출근</span>
              <span className="home-row-chevron" aria-hidden="true">
                ›
              </span>
            </Link>

            <Link href="/wallet" className="home-row">
              <span className="home-row-icon" aria-hidden="true">
                💰
              </span>
              <span className="home-row-label">지급·복지</span>
              <span className="home-row-chevron" aria-hidden="true">
                ›
              </span>
            </Link>

            <Link href="/schedule" className="home-row">
              <span className="home-row-icon" aria-hidden="true">
                📋
              </span>
              <span className="home-row-label">내 일정</span>
              <span className="home-row-chevron" aria-hidden="true">
                ›
              </span>
            </Link>
          </nav>

          {/* 내 설정 — 접이식(인라인 유지) */}
          <section aria-labelledby="settings-heading" style={{ marginBottom: '1.5rem' }}>
            <button
              type="button"
              className="home-row"
              aria-expanded={settingsOpen}
              aria-controls="settings-panel"
              onClick={() => setSettingsOpen((v) => !v)}
            >
              <span className="home-row-icon" aria-hidden="true">
                ⚙️
              </span>
              <span className="home-row-label" id="settings-heading">
                내 설정
              </span>
              <span className="home-row-chevron" aria-hidden="true">
                {settingsOpen ? '⌄' : '›'}
              </span>
            </button>
            {settingsOpen ? (
              <div id="settings-panel" style={{ marginTop: '1rem' }}>
                <SeniorProfileForm />
              </div>
            ) : null}
          </section>

          <button
            type="button"
            className="touch-btn secondary"
            onClick={() => setLogoutOpen(true)}
          >
            로그아웃
          </button>

          <ConfirmModal
            open={logoutOpen}
            icon="👋"
            destructive
            title="로그아웃 할까요?"
            description="다시 들어오려면 휴대폰 인증을 한 번 더 해야 해요."
            confirmLabel="네, 로그아웃"
            cancelLabel="그냥 있을게요"
            onConfirm={handleLogout}
            onCancel={() => setLogoutOpen(false)}
          />
        </>
      ) : (
        <>
          <header className="home-hero" style={{ marginBottom: '0.5rem' }}>
            <p className="home-hero-brand">틈새알바</p>
            <h1 className="home-hero-greeting">
              쉽고 가까운 일자리를
              <br />
              말로 찾아드려요
            </h1>
          </header>
          <AuthFlow onAuthed={() => setAuthed(true)} />
        </>
      )}

      <section aria-labelledby="connect-heading" style={{ marginTop: '2.5rem' }}>
        <h2 id="connect-heading" style={{ fontSize: '1.2rem', color: 'var(--faint)' }}>
          서버 상태
        </h2>
        <HealthButton />
      </section>
    </main>
  );
}
