'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getJobRecommendations,
  ApiError,
  type JobRecommendationsResponse,
  type RecommendationCandidate,
} from '@/lib/api';
import ConfirmModal from './ConfirmModal';

/**
 * M4 구인자 추천·확정 인원 화면 (03_IMPL §M4.8.2).
 * GET /v3/jobs/{id}/recommendations → 정원 진행바(confirmed/headcount),
 * 마스킹 후보 리스트(이름·거리·점수·상태 배지). 정원 충족(status=filled) 시
 * "정원 충족" 알림 배너 표시(job.filled 수신 상당 — 폴링으로 반영).
 *
 * 폴링: 자동 확정(System)이 비동기로 일어나므로 일정 간격 재조회한다(데모 staging 관통).
 * 확정은 System 자동 확정이라 클라이언트 확정 API 가 없다 — '확정' 버튼은 확인 모달 후
 * 즉시 재조회(load)로 자동 확정 반영을 트리거한다(엔드포인트 신설 없음).
 *
 * page.tsx 드릴다운에서 jobId/onBack 을 주입하면 폼 없이 자동 로드한다.
 * jobId 미주입 시 공고 ID 직접 입력 폼을 폴백으로 제공한다.
 */

const POLL_MS = 5000;

const STATUS_LABEL: Record<string, { label: string; icon: string; cls: string }> = {
  open: { label: '모집 중', icon: '🟢', cls: 'badge-open' },
  matching: { label: '매칭 중', icon: '🔵', cls: 'badge-matching' },
  filled: { label: '정원 충족', icon: '🟣', cls: 'badge-filled' },
  done: { label: '완료', icon: '⚫', cls: 'badge-done' },
  cancelled: { label: '종료됨', icon: '🔴', cls: 'badge-cancelled' },
};

function distanceText(distanceM: number): string {
  const km = distanceM / 1000;
  return km >= 1 ? `${km.toFixed(1)}km` : `${distanceM}m`;
}

export interface JobRecommendationsProps {
  /** page.tsx 드릴다운에서 주입하는 공고 ID. */
  jobId?: string;
  /** 목록으로 돌아가기. */
  onBack?: () => void;
}

export default function JobRecommendations({ jobId: injectedJobId, onBack }: JobRecommendationsProps = {}) {
  const [jobIdInput, setJobIdInput] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [data, setData] = useState<JobRecommendationsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const prevFilledRef = useRef(false);
  const [filledNotice, setFilledNotice] = useState(false);

  // 후보 확정 확인 모달(자동 확정 트리거 — 재조회).
  const [confirmCand, setConfirmCand] = useState<RecommendationCandidate | null>(null);

  const load = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await getJobRecommendations(id);
      setData(res);
      const isFilled = res.status === 'filled' || res.confirmed_count >= res.headcount;
      if (isFilled && !prevFilledRef.current) {
        setFilledNotice(true);
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([40, 30, 40]);
        }
      }
      prevFilledRef.current = isFilled;
    } catch (err) {
      setError(err instanceof ApiError ? recoError(err) : '현황을 불러오지 못했습니다.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  // 주입된 jobId 자동 로드(드릴다운 진입).
  useEffect(() => {
    if (!injectedJobId) return;
    prevFilledRef.current = false;
    setFilledNotice(false);
    setSubmitted(injectedJobId);
    void load(injectedJobId);
  }, [injectedJobId, load]);

  // 폴링(자동 확정 비동기 반영).
  useEffect(() => {
    if (!submitted || !autoRefresh) return;
    const timer = setInterval(() => void load(submitted), POLL_MS);
    return () => clearInterval(timer);
  }, [submitted, autoRefresh, load]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const id = jobIdInput.trim();
    if (!id) return;
    prevFilledRef.current = false;
    setFilledNotice(false);
    setSubmitted(id);
    void load(id);
  }

  const headcount = data?.headcount ?? 0;
  const confirmed = data?.confirmed_count ?? 0;
  const pct = headcount > 0 ? Math.min(100, Math.round((confirmed / headcount) * 100)) : 0;
  const isFilled = data ? confirmed >= headcount || data.status === 'filled' : false;
  const st = data ? STATUS_LABEL[data.status] ?? { label: data.status, icon: '•', cls: '' } : null;

  return (
    <section aria-labelledby="reco-heading">
      <h2 id="reco-heading" className="section-title">
        추천·확정 인원
      </h2>

      {/* 폴백: jobId 미주입 시 직접 입력 폼 */}
      {!injectedJobId && (
        <>
          <p className="field-hint">
            공고 ID를 입력하면 추천 후보와 확정 인원 현황을 볼 수 있어요. (공고 등록 후 표시된 ID)
          </p>
          <form onSubmit={handleSubmit}>
            <div className="field">
              <label className="field-label" htmlFor="reco-job-id">
                공고 ID
              </label>
              <input
                id="reco-job-id"
                className="text-input"
                value={jobIdInput}
                placeholder="예: 3f0c... (등록 완료 화면의 공고 ID)"
                onChange={(e) => setJobIdInput(e.target.value)}
                inputMode="text"
                autoComplete="off"
              />
            </div>
            <button type="submit" className="btn" disabled={!jobIdInput.trim() || loading} aria-busy={loading}>
              {loading && !data ? '불러오는 중…' : '현황 보기'}
            </button>
          </form>
        </>
      )}

      {/* 로딩(주입 진입 초기) */}
      {injectedJobId && loading && !data && !error && (
        <p role="status" aria-live="polite" className="field-hint">
          현황을 불러오는 중입니다…
        </p>
      )}

      {error && (
        <p role="alert" className="status-err" style={{ marginTop: '0.75rem' }}>
          {error}
        </p>
      )}

      {data && (
        <div style={{ marginTop: injectedJobId ? 0 : '1.25rem' }}>
          {/* 정원 충족 알림 배너(job.filled 수신 표시) */}
          {filledNotice && (
            <div className="filled-banner" role="status" aria-live="assertive">
              <span aria-hidden="true" style={{ fontSize: '1.6rem' }}>
                🎉
              </span>
              <span>{headcount}명 인원이 모두 확정되었습니다!</span>
            </div>
          )}

          {/* 공고 현황 카드 */}
          <section className="card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
                marginBottom: '0.75rem',
              }}
            >
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>공고 현황</h3>
              {st && (
                <span className={`status-badge ${st.cls}`}>
                  <span aria-hidden="true">{st.icon}</span> {st.label}
                </span>
              )}
            </div>

            <div className="capacity">
              <div className="capacity-head">
                <span className="field-hint" style={{ margin: 0 }}>
                  확정 인원
                </span>
                <span className="capacity-count">
                  <span className="capacity-confirmed">{confirmed}</span> / {headcount}명
                </span>
              </div>
              <div
                className="capacity-bar"
                role="progressbar"
                aria-valuenow={confirmed}
                aria-valuemin={0}
                aria-valuemax={headcount}
                aria-label={`확정 인원 ${confirmed}명, 정원 ${headcount}명`}
              >
                <div className={`capacity-fill${isFilled ? ' full' : ''}`} style={{ width: `${pct}%` }} />
              </div>
              <p className="field-hint" style={{ marginTop: '0.5rem' }}>
                신청 {data.applied_count}명 · 확정 {confirmed}명
                {isFilled ? ' · 정원 충족 ✓' : ''}
              </p>
            </div>
          </section>

          {/* 추천 후보 */}
          <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: '0.25rem 0 0.6rem' }}>
            추천 후보 {data.candidates.length}명
          </h3>
          {data.candidates.length === 0 ? (
            <div className="empty-state reco-empty" role="status" aria-live="polite">
              <span className="empty-state-emoji" aria-hidden="true">
                ⏳
              </span>
              <span className="empty-state-title">
                아직 추천된
                <br />
                후보가 없습니다
              </span>
              <span>잠시 후 자동으로 후보가 표시됩니다.</span>
            </div>
          ) : (
            <ul className="cand-list">
              {data.candidates.map((c) => (
                <CandidateRow
                  key={`${c.rank}-${c.senior_masked_name}-${c.distance_m}`}
                  c={c}
                  onConfirm={() => setConfirmCand(c)}
                />
              ))}
            </ul>
          )}

          {/* 자동 갱신 토글 */}
          <button
            type="button"
            className={`toggle${autoRefresh ? ' on' : ''}`}
            role="switch"
            aria-checked={autoRefresh}
            onClick={() => setAutoRefresh((v) => !v)}
            style={{ marginTop: '1rem' }}
          >
            <span className="toggle-text">
              <span aria-hidden="true">🔄</span> 자동 갱신
            </span>
            <span className="toggle-track" aria-hidden="true">
              <span className="toggle-thumb" />
            </span>
            <span style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--muted)' }}>
              {autoRefresh ? '켜짐' : '꺼짐'}
            </span>
          </button>

          <button
            type="button"
            className="btn secondary"
            onClick={() => void load(submitted)}
            disabled={loading}
            style={{ marginTop: '0.75rem' }}
          >
            {loading ? '새로고침 중…' : '새로고침'}
          </button>

          {onBack && (
            <button type="button" className="btn neutral" onClick={onBack} style={{ marginTop: '0.75rem' }}>
              공고 목록으로
            </button>
          )}
        </div>
      )}

      {/* 후보 확정 확인 모달 */}
      <ConfirmModal
        open={confirmCand !== null}
        title={confirmCand ? `${confirmCand.senior_masked_name} 님을 확정할까요?` : ''}
        description="확정하면 시니어에게 확정 알림이 갑니다. 자동 확정 결과는 잠시 후 현황에 반영됩니다."
        confirmLabel="확정"
        onCancel={() => setConfirmCand(null)}
        onConfirm={() => {
          setConfirmCand(null);
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate([40, 30, 40]);
          }
          // 확정 전용 클라이언트 API 없음(System 자동 확정) — 즉시 재조회로 반영 트리거.
          void load(submitted);
        }}
      />
    </section>
  );
}

function CandidateRow({
  c,
  onConfirm,
}: {
  c: RecommendationCandidate;
  onConfirm: () => void;
}) {
  const confirmed = c.application_status === 'confirmed' || c.application_status === 'completed';
  return (
    <li className={`cand-row${confirmed ? ' confirmed' : ''}`}>
      <span className="cand-rank" aria-hidden="true">
        {c.rank}
      </span>
      <span className="cand-main">
        <span className="cand-name">{c.senior_masked_name}</span>
        <span className="cand-meta">
          거리 {distanceText(c.distance_m)} · 점수 {c.score.toFixed(2)}
        </span>
      </span>
      {confirmed ? (
        <span className="badge app-confirmed">확정</span>
      ) : (
        <button
          type="button"
          className="badge-btn"
          onClick={onConfirm}
          aria-label={`${c.senior_masked_name} 확정하기`}
        >
          확정
        </button>
      )}
    </li>
  );
}

/** recommendations 실패 상태코드를 구인자 메시지로(§M4.4.4). */
function recoError(err: ApiError): string {
  switch (err.status) {
    case 403:
      return '본인 공고만 조회할 수 있습니다.';
    case 404:
      return '해당 공고를 찾을 수 없습니다. 공고 ID를 확인해 주세요.';
    default:
      return err.message;
  }
}
