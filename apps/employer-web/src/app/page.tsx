'use client';

import { useEffect, useState } from 'react';
import EmployerAuthFlow from '@/components/EmployerAuthFlow';
import BusinessProfileForm from '@/components/BusinessProfileForm';
import JobPostForm from '@/components/JobPostForm';
import JobRecommendations from '@/components/JobRecommendations';
import CompletionConfirm from '@/components/CompletionConfirm';
import PayoutSummary from '@/components/PayoutSummary';
import { isAuthenticated, clearTokens } from '@/lib/api';

type Tab = 'post' | 'reco' | 'confirm' | 'payout' | 'profile';

/**
 * 구인자 PWA 홈.
 * 미인증 → 본인인증(M1). 인증 후 탭: 공고 등록(M2) / 사업장 정보(M1).
 * 03_IMPL §M1.7.2·§M2.6 의 화면 흐름을 웹앱으로 구현.
 */
export default function HomePage() {
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('post');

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
          아이콘 몇 번으로 공고를 등록하세요.
        </p>
      </header>

      {!ready ? (
        <p role="status" aria-live="polite">
          준비 중입니다…
        </p>
      ) : authed ? (
        <>
          <div className="tabs" role="tablist" aria-label="구인자 메뉴">
            <button
              type="button"
              role="tab"
              id="tab-post"
              aria-selected={tab === 'post'}
              aria-controls="panel-post"
              className="tab"
              onClick={() => setTab('post')}
            >
              공고 등록
            </button>
            <button
              type="button"
              role="tab"
              id="tab-reco"
              aria-selected={tab === 'reco'}
              aria-controls="panel-reco"
              className="tab"
              onClick={() => setTab('reco')}
            >
              추천·확정
            </button>
            <button
              type="button"
              role="tab"
              id="tab-confirm"
              aria-selected={tab === 'confirm'}
              aria-controls="panel-confirm"
              className="tab"
              onClick={() => setTab('confirm')}
            >
              근무 확인
            </button>
            <button
              type="button"
              role="tab"
              id="tab-payout"
              aria-selected={tab === 'payout'}
              aria-controls="panel-payout"
              className="tab"
              onClick={() => setTab('payout')}
            >
              지급
            </button>
            <button
              type="button"
              role="tab"
              id="tab-profile"
              aria-selected={tab === 'profile'}
              aria-controls="panel-profile"
              className="tab"
              onClick={() => setTab('profile')}
            >
              사업장 정보
            </button>
          </div>

          {tab === 'post' && (
            <div role="tabpanel" id="panel-post" aria-labelledby="tab-post">
              <JobPostForm />
            </div>
          )}
          {tab === 'reco' && (
            <div role="tabpanel" id="panel-reco" aria-labelledby="tab-reco">
              <JobRecommendations />
            </div>
          )}
          {tab === 'confirm' && (
            <div role="tabpanel" id="panel-confirm" aria-labelledby="tab-confirm">
              <CompletionConfirm />
            </div>
          )}
          {tab === 'payout' && (
            <div role="tabpanel" id="panel-payout" aria-labelledby="tab-payout">
              <PayoutSummary />
            </div>
          )}
          {tab === 'profile' && (
            <div role="tabpanel" id="panel-profile" aria-labelledby="tab-profile">
              <BusinessProfileForm />
            </div>
          )}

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
