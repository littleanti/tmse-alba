'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getJobRecommendations,
  ApiError,
  type JobRecommendationsResponse,
  type RecommendationCandidate,
  type ApplicationStatus,
} from '@/lib/api';

/**
 * M4 구인자 추천·확정 인원 화면 (03_IMPL §M4.8.2).
 * GET /v3/jobs/{id}/recommendations → 정원 진행바(confirmed/headcount),
 * 마스킹 후보 리스트(이름·거리·신뢰밴드·상태 배지). 정원 충족(status=filled) 시
 * "정원 충족" 알림 배너 표시(job.filled 수신 상당 — 폴링으로 반영).
 *
 * 폴링: 자동 확정(System)이 비동기로 일어나므로 일정 간격 재조회한다(데모 staging 관통).
 */

const POLL_MS = 5000;

const STATUS_LABEL: Record<string, { label: string; icon: string }> = {
  open: { label: '모집 중', icon: '🟢' },
  matching: { label: '매칭 중', icon: '🔵' },
  filled: { label: '정원 충족', icon: '🟣' },
  done: { label: '완료', icon: '⚫' },
  cancelled: { label: '종료됨', icon: '🔴' },
};

const APP_STATUS_LABEL: Record<ApplicationStatus | 'none', { label: string; cls: string }> = {
  confirmed: { label: '확정', cls: 'app-confirmed' },
  applied: { label: '신청', cls: 'app-applied' },
  cancelled: { label: '취소', cls: '' },
  no_show: { label: '미출근', cls: '' },
  completed: { label: '완료', cls: 'app-confirmed' },
  none: { label: '추천', cls: '' },
};

const TRUST_LABEL: Record<string, { label: string; cls: string }> = {
  high: { label: '신뢰 높음', cls: 'trust-high' },
  mid: { label: '신뢰 보통', cls: 'trust-mid' },
  low: { label: '신뢰 낮음', cls: 'trust-low' },
};

function distanceText(distanceM: number): string {
  const km = distanceM / 1000;
  return km >= 1 ? `${km.toFixed(1)}km` : `${distanceM}m`;
}

export default function JobRecommendations() {
  const [jobId, setJobId] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [data, setData] = useState<JobRecommendationsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const prevFilledRef = useRef(false);
  const [filledNotice, setFilledNotice] = useState(false);

  const load = useCallback(
    async (id: string) => {
      if (!id) return;
      setLoading(true);
      setError('');
      try {
        const res = await getJobRecommendations(id);
        setData(res);
        // 정원 충족(filled) 전이 감지 → 알림 배너(job.filled 수신 상당)
        const isFilled =
          res.status === 'filled' || res.confirmed_count >= res.headcount;
        if (isFilled && !prevFilledRef.current) {
          setFilledNotice(true);
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate([40, 30, 40]);
          }
        }
        prevFilledRef.current = isFilled;
      } catch (err) {
        setError(
          err instanceof ApiError ? recoError(err) : '현황을 불러오지 못했습니다.',
        );
        setData(null);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // 폴링(자동 확정 비동기 반영)
  useEffect(() => {
    if (!submitted || !autoRefresh) return;
    const timer = setInterval(() => void load(submitted), POLL_MS);
    return () => clearInterval(timer);
  }, [submitted, autoRefresh, load]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const id = jobId.trim();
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
  const st = data ? STATUS_LABEL[data.status] ?? { label: data.status, icon: '•' } : null;

  return (
    <section aria-labelledby="reco-heading">
      <h2 id="reco-heading" className="section-title">
        추천·확정 인원
      </h2>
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
            value={jobId}
            placeholder="예: 3f0c... (등록 완료 화면의 공고 ID)"
            onChange={(e) => setJobId(e.target.value)}
            inputMode="text"
            autoComplete="off"
          />
        </div>
        <button type="submit" className="btn" disabled={!jobId.trim() || loading} aria-busy={loading}>
          {loading && !data ? '불러오는 중…' : '현황 보기'}
        </button>
      </form>

      {error && (
        <p role="alert" className="status-err" style={{ marginTop: '0.75rem' }}>
          {error}
        </p>
      )}

      {data && (
        <div style={{ marginTop: '1.25rem' }}>
          {/* 정원 충족 알림 배너(job.filled 수신 표시) */}
          {filledNotice && (
            <div className="filled-banner" role="status" aria-live="assertive">
              <span aria-hidden="true" style={{ fontSize: '1.6rem' }}>
                🎉
              </span>
              <span>{headcount}명 인원이 모두 확정되었습니다!</span>
            </div>
          )}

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
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>공고 현황</h3>
              {st && (
                <span className="status-badge">
                  <span aria-hidden="true">{st.icon}</span> {st.label}
                </span>
              )}
            </div>

            {/* 정원 진행바 */}
            <div className="capacity">
              <div className="capacity-head">
                <span className="field-hint" style={{ margin: 0 }}>
                  확정 인원
                </span>
                <span className="capacity-count">
                  {confirmed} / {headcount}명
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

          <h3 style={{ fontSize: '1.05rem', margin: '0 0 0.6rem' }}>
            추천 후보 {data.candidates.length}명
          </h3>
          {data.candidates.length === 0 ? (
            <p className="reco-empty">아직 추천된 후보가 없습니다.</p>
          ) : (
            <ul className="cand-list">
              {data.candidates.map((c) => (
                <CandidateRow key={`${c.rank}-${c.senior_masked_name}-${c.distance_m}`} c={c} />
              ))}
            </ul>
          )}

          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
            <button
              type="button"
              className="btn secondary"
              onClick={() => void load(submitted)}
              disabled={loading}
            >
              새로고침
            </button>
            <button
              type="button"
              className="btn secondary"
              role="switch"
              aria-checked={autoRefresh}
              onClick={() => setAutoRefresh((v) => !v)}
            >
              자동 갱신 {autoRefresh ? '켜짐' : '꺼짐'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function CandidateRow({ c }: { c: RecommendationCandidate }) {
  const appSt = APP_STATUS_LABEL[c.application_status] ?? APP_STATUS_LABEL.none;
  const trust = TRUST_LABEL[c.trust_band] ?? TRUST_LABEL.mid;
  const confirmed = c.application_status === 'confirmed';
  return (
    <li className={`cand-row${confirmed ? ' confirmed' : ''}`}>
      <span className="cand-rank" aria-hidden="true">
        #{c.rank}
      </span>
      <span className="cand-main">
        <span className="cand-name">{c.senior_masked_name}</span>
        <span className="cand-meta">
          거리 {distanceText(c.distance_m)} · 점수 {c.score.toFixed(2)}
        </span>
      </span>
      <span className="cand-badges">
        <span className={`badge ${appSt.cls}`}>{appSt.label}</span>
        <span className={`badge ${trust.cls}`}>{trust.label}</span>
      </span>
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
