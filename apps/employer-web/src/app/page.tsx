'use client';

import { useEffect, useState } from 'react';
import EmployerAuthFlow from '@/components/EmployerAuthFlow';
import BusinessProfileForm from '@/components/BusinessProfileForm';
import JobPostForm from '@/components/JobPostForm';
import JobRecommendations from '@/components/JobRecommendations';
import CompletionConfirm from '@/components/CompletionConfirm';
import PayoutSummary from '@/components/PayoutSummary';
import EmployerHome from '@/components/EmployerHome';
import JobList from '@/components/JobList';
import WorkerList from '@/components/WorkerList';
import { isAuthenticated, clearTokens } from '@/lib/api';

/**
 * 구인자 PWA 셸 (목업 docs/구인자 앱 목업.dc.html).
 *
 * 하단 고정 5탭 내비게이션:
 *  - post    📝 공고 등록   : 오늘 할 일 홈 → '새 공고 등록' → JobPostForm
 *  - reco    👥 추천·확정   : 내 공고 목록(JobList) → JobRecommendations(jobId)
 *  - confirm ✅ 근무 확인   : 내 공고 목록 → 근무자 목록(WorkerList) → CompletionConfirm(applicationId)
 *  - payout  💳 지급        : 내 공고 목록 → 완료 근무자 목록 → PayoutSummary(applicationId)
 *  - profile 🏢 사업장      : BusinessProfileForm
 *
 * 드릴다운 라우팅 상태는 본 컴포넌트가 들고, 상세 컴포넌트에 jobId/applicationId·onBack 을 주입한다
 * (2단계에서 상세 본문이 이 props 를 사용한다 — 현재는 옵셔널로 안전하게 무시).
 * 각 상세에는 '← 목록' 뒤로가기 + 'ID 직접 입력' 폴백 토글을 둔다.
 */

type Tab = 'post' | 'reco' | 'confirm' | 'payout' | 'profile';

interface TabDef {
  key: Tab;
  emoji: string;
  label: string;
}

const TABS: TabDef[] = [
  { key: 'post', emoji: '📝', label: '공고 등록' },
  { key: 'reco', emoji: '👥', label: '추천·확정' },
  { key: 'confirm', emoji: '✅', label: '근무 확인' },
  { key: 'payout', emoji: '💳', label: '지급' },
  { key: 'profile', emoji: '🏢', label: '사업장' },
];

export default function HomePage() {
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('post');

  // 드릴다운 선택 상태(탭별).
  const [postShowForm, setPostShowForm] = useState(false); // 홈 요약 ↔ 등록 폼
  const [recoJobId, setRecoJobId] = useState<string | null>(null);
  const [confirmJobId, setConfirmJobId] = useState<string | null>(null);
  const [confirmAppId, setConfirmAppId] = useState<string | null>(null);
  const [payoutJobId, setPayoutJobId] = useState<string | null>(null);
  const [payoutAppId, setPayoutAppId] = useState<string | null>(null);

  // 'ID 직접 입력' 폴백 토글(목록 없이 번호로 바로 진입).
  const [recoManual, setRecoManual] = useState(false);
  const [confirmManual, setConfirmManual] = useState(false);
  const [payoutManual, setPayoutManual] = useState(false);

  useEffect(() => {
    setAuthed(isAuthenticated());
    setReady(true);
  }, []);

  function handleLogout() {
    clearTokens();
    setAuthed(false);
  }

  function selectTab(next: Tab) {
    setTab(next);
  }

  return (
    <>
      <main
        style={{
          maxWidth: '44rem',
          margin: '0 auto',
          padding: '1.5rem 1.25rem',
          paddingBottom: 'calc(var(--bottom-nav-h) + 1.5rem)',
        }}
      >
        <header style={{ marginBottom: '1.5rem' }}>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--accent)' }}>
            틈새알바 구인자
          </div>
          <p className="field-hint" style={{ margin: '0.25rem 0 0' }}>
            아이콘 누르고 날짜만 고르면 1분이면 끝
          </p>
        </header>

        {!ready ? (
          <p role="status" aria-live="polite" className="field-hint">
            준비 중입니다…
          </p>
        ) : !authed ? (
          <EmployerAuthFlow onAuthed={() => setAuthed(true)} />
        ) : (
          <>
            {tab === 'post' && (
              <div role="region" aria-label="공고 등록">
                {postShowForm ? (
                  <>
                    <button
                      type="button"
                      className="back-link"
                      onClick={() => setPostShowForm(false)}
                    >
                      <span aria-hidden="true">←</span> 오늘 할 일
                    </button>
                    <JobPostForm />
                  </>
                ) : (
                  <EmployerHome
                    onGoReco={() => selectTab('reco')}
                    onGoConfirm={() => selectTab('confirm')}
                    onGoPayout={() => selectTab('payout')}
                    onNewJob={() => setPostShowForm(true)}
                  />
                )}
              </div>
            )}

            {tab === 'reco' && (
              <div role="region" aria-label="추천·확정">
                {recoJobId ? (
                  <>
                    <button
                      type="button"
                      className="back-link"
                      onClick={() => setRecoJobId(null)}
                    >
                      <span aria-hidden="true">←</span> 공고 목록
                    </button>
                    <JobRecommendations jobId={recoJobId} onBack={() => setRecoJobId(null)} />
                  </>
                ) : recoManual ? (
                  <>
                    <button
                      type="button"
                      className="back-link"
                      onClick={() => setRecoManual(false)}
                    >
                      <span aria-hidden="true">←</span> 공고 목록
                    </button>
                    <JobRecommendations onBack={() => setRecoManual(false)} />
                  </>
                ) : (
                  <>
                    <JobList
                      subtitle="공고를 눌러 추천 후보와 확정 인원을 확인하세요."
                      onSelect={(id) => setRecoJobId(id)}
                    />
                    <button
                      type="button"
                      className="btn neutral"
                      style={{ marginTop: '1rem' }}
                      onClick={() => setRecoManual(true)}
                    >
                      공고 ID 직접 입력
                    </button>
                  </>
                )}
              </div>
            )}

            {tab === 'confirm' && (
              <div role="region" aria-label="근무 확인">
                {confirmAppId ? (
                  <>
                    <button
                      type="button"
                      className="back-link"
                      onClick={() => setConfirmAppId(null)}
                    >
                      <span aria-hidden="true">←</span> 근무자 목록
                    </button>
                    <CompletionConfirm
                      applicationId={confirmAppId}
                      onBack={() => setConfirmAppId(null)}
                    />
                  </>
                ) : confirmJobId ? (
                  <>
                    <button
                      type="button"
                      className="back-link"
                      onClick={() => setConfirmJobId(null)}
                    >
                      <span aria-hidden="true">←</span> 공고 목록
                    </button>
                    <WorkerList
                      jobId={confirmJobId}
                      subtitle="근무자를 눌러 근무 완료를 확인하세요."
                      onSelect={(appId) => setConfirmAppId(appId)}
                    />
                  </>
                ) : confirmManual ? (
                  <>
                    <button
                      type="button"
                      className="back-link"
                      onClick={() => setConfirmManual(false)}
                    >
                      <span aria-hidden="true">←</span> 공고 목록
                    </button>
                    <CompletionConfirm onBack={() => setConfirmManual(false)} />
                  </>
                ) : (
                  <>
                    <JobList
                      subtitle="근무 확인할 공고를 선택하세요."
                      filter={(j) =>
                        j.status === 'matching' || j.status === 'filled' || j.status === 'done'
                      }
                      onSelect={(id) => setConfirmJobId(id)}
                    />
                    <button
                      type="button"
                      className="btn neutral"
                      style={{ marginTop: '1rem' }}
                      onClick={() => setConfirmManual(true)}
                    >
                      신청 번호 직접 입력
                    </button>
                  </>
                )}
              </div>
            )}

            {tab === 'payout' && (
              <div role="region" aria-label="지급">
                {payoutAppId ? (
                  <>
                    <button
                      type="button"
                      className="back-link"
                      onClick={() => setPayoutAppId(null)}
                    >
                      <span aria-hidden="true">←</span> 근무자 목록
                    </button>
                    <PayoutSummary
                      applicationId={payoutAppId}
                      onBack={() => setPayoutAppId(null)}
                    />
                  </>
                ) : payoutJobId ? (
                  <>
                    <button
                      type="button"
                      className="back-link"
                      onClick={() => setPayoutJobId(null)}
                    >
                      <span aria-hidden="true">←</span> 공고 목록
                    </button>
                    <WorkerList
                      jobId={payoutJobId}
                      subtitle="완료된 근무자를 눌러 지급 요약을 확인하세요."
                      filter={(w) =>
                        w.applicationStatus === 'completed' || w.proofStatus === 'verified'
                      }
                      onSelect={(appId) => setPayoutAppId(appId)}
                    />
                  </>
                ) : payoutManual ? (
                  <>
                    <button
                      type="button"
                      className="back-link"
                      onClick={() => setPayoutManual(false)}
                    >
                      <span aria-hidden="true">←</span> 공고 목록
                    </button>
                    <PayoutSummary onBack={() => setPayoutManual(false)} />
                  </>
                ) : (
                  <>
                    <JobList
                      subtitle="지급할 공고를 선택하세요."
                      filter={(j) => j.status === 'filled' || j.status === 'done'}
                      onSelect={(id) => setPayoutJobId(id)}
                    />
                    <button
                      type="button"
                      className="btn neutral"
                      style={{ marginTop: '1rem' }}
                      onClick={() => setPayoutManual(true)}
                    >
                      신청 ID 직접 입력
                    </button>
                  </>
                )}
              </div>
            )}

            {tab === 'profile' && (
              <div role="region" aria-label="사업장 정보">
                <BusinessProfileForm />
                <button
                  type="button"
                  className="btn neutral"
                  style={{ marginTop: '1.5rem' }}
                  onClick={handleLogout}
                >
                  로그아웃
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {ready && authed && (
        <nav className="bottom-nav" role="navigation" aria-label="구인자 메뉴">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              className="bottom-nav-item"
              aria-current={tab === t.key ? 'page' : undefined}
              aria-label={t.label}
              onClick={() => selectTab(t.key)}
            >
              <span className="bn-emoji" aria-hidden="true">
                {t.emoji}
              </span>
              <span className="bn-label">{t.label}</span>
            </button>
          ))}
        </nav>
      )}
    </>
  );
}
