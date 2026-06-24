'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  autoSearch,
  applyToJob,
  ApiError,
  type AutoSearchRequest,
  type AutoSearchResponse,
  type MatchRecommendation,
  type ApplyResponse,
} from '@/lib/api';
import { speak, vibrate, HAPTIC } from '@/lib/a11y';
import BigJobCard from './BigJobCard';
import ConfirmModal from './ConfirmModal';

/**
 * M4 매칭 흐름 (03_IMPL §M4.8.1).
 * auto-search 호출 → 큰 카드 후보 1~3장 → 원터치 신청(POST /v3/jobs/{id}/apply)
 *   → 성공 시 TTS 음성 안내 + 햅틱 성공 피드백.
 * 한 화면당 카드 1장 강조(좌우 넘김 2~3장). 빈 결과는 조건 완화 안내.
 *
 * request 가 주어지면 마운트 시 자동 검색(음성 흐름 연계),
 * 없으면 부모가 buttons 로 트리거할 수 있게 onSearch 를 노출한다.
 */

type Phase = 'searching' | 'results' | 'applied' | 'error';

interface AppliedState {
  res: ApplyResponse;
  jobTitle: string;
}

export default function MatchFlow({
  request,
  ttsEnabled = true,
  autoStart = true,
  onRestart,
}: {
  request: AutoSearchRequest;
  ttsEnabled?: boolean;
  autoStart?: boolean;
  onRestart?: () => void;
}) {
  const [phase, setPhase] = useState<Phase>(autoStart ? 'searching' : 'results');
  const [data, setData] = useState<AutoSearchResponse | null>(null);
  const [active, setActive] = useState(0);
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState<AppliedState | null>(null);
  const [error, setError] = useState('');
  // 신청 확인 모달 대상(오터치 방지 — 목업 "신청 확인 팝업")
  const [confirmTarget, setConfirmTarget] = useState<MatchRecommendation | null>(null);
  const startedRef = useRef(false);

  const runSearch = useCallback(async () => {
    setPhase('searching');
    setError('');
    setApplied(null);
    setActive(0);
    try {
      const res = await autoSearch(request);
      setData(res);
      setPhase('results');
      const n = res.recommendations.length;
      if (n === 0) {
        speak(
          '지금은 가까운 일이 없어요. 조건을 넓혀서 다시 찾아볼 수 있어요.',
          ttsEnabled,
        );
      } else {
        vibrate(HAPTIC.select);
        speak(
          n === 1
            ? '맞는 일자리 한 곳을 찾았어요. 카드를 확인하고 신청해 보세요.'
            : `맞는 일자리 ${n}곳을 찾았어요. 카드를 넘기면서 골라 보세요.`,
          ttsEnabled,
        );
      }
    } catch (err) {
      vibrate(HAPTIC.error);
      const msg =
        err instanceof ApiError
          ? err.message
          : '일자리를 찾는 중 문제가 발생했습니다. 다시 시도해 주세요.';
      setError(msg);
      setPhase('error');
      speak(msg, ttsEnabled);
    }
  }, [request, ttsEnabled]);

  useEffect(() => {
    if (autoStart && !startedRef.current) {
      startedRef.current = true;
      void runSearch();
    }
  }, [autoStart, runSearch]);

  const recommendations: MatchRecommendation[] = data?.recommendations ?? [];
  const current = recommendations[active];

  const handleApply = useCallback(
    async (rec: MatchRecommendation) => {
      setApplying(true);
      setError('');
      try {
        const res = await applyToJob(rec.job.job_id, rec.recommendation_id);
        const jobTitle = rec.job.title ?? '신청하신 일자리';
        setApplied({ res, jobTitle });
        setPhase('applied');
        vibrate(HAPTIC.success);
        // 성공 TTS 음성 안내(§M4.8.1)
        speak(
          res.status === 'confirmed'
            ? '신청이 완료되고 바로 확정되었어요. 근무 안내를 다시 알려드릴게요.'
            : '신청이 완료되었어요. 확정되면 다시 알려드릴게요.',
          ttsEnabled,
        );
      } catch (err) {
        vibrate(HAPTIC.error);
        const msg =
          err instanceof ApiError
            ? applyErrorMessage(err)
            : '신청 중 문제가 발생했습니다. 다시 시도해 주세요.';
        setError(msg);
        speak(msg, ttsEnabled);
      } finally {
        setApplying(false);
        setConfirmTarget(null);
      }
    },
    [ttsEnabled],
  );

  /* ── 검색 중(목업: 원형 스피너 + 안내) ── */
  if (phase === 'searching') {
    return (
      <div className="state-hero" role="status" aria-live="polite">
        <div className="spinner" aria-hidden="true" />
        <p className="state-hero-title">
          <span aria-hidden="true">🔎 </span>가까운 일자리를 찾고 있어요…
        </p>
        <p className="state-hero-sub">잠깐만 기다려 주세요</p>
      </div>
    );
  }

  /* ── 오류 ── */
  if (phase === 'error') {
    return (
      <div className="state-hero" role="alert">
        <div className="state-hero-icon warn" aria-hidden="true">
          ⚠️
        </div>
        <p className="state-hero-title">{error}</p>
        <button
          type="button"
          className="touch-btn"
          style={{ marginTop: '0.5rem' }}
          onClick={() => void runSearch()}
        >
          다시 찾기
        </button>
      </div>
    );
  }

  /* ── 신청 완료(원터치 성공) — 목업: 🎉 큰 원형 아이콘 + 요약 ── */
  if (phase === 'applied' && applied) {
    const confirmed = applied.res.status === 'confirmed';
    return (
      <div role="status" aria-live="assertive" className="state-hero">
        <div className="state-hero-icon" aria-hidden="true">
          {confirmed ? '🎉' : '📩'}
        </div>
        <p className="state-hero-title">
          {confirmed
            ? `${applied.jobTitle} 신청이 확정됐어요!`
            : `${applied.jobTitle} 신청했어요!`}
        </p>
        <p className="state-hero-sub">
          {confirmed
            ? '근무 안내를 곧 다시 알려드릴게요.'
            : '구인자가 자리를 확인하면 문자로 알려드릴게요.'}
        </p>
        <button
          type="button"
          className="touch-btn secondary"
          style={{ marginTop: '0.5rem' }}
          onClick={() => {
            if (onRestart) onRestart();
            else void runSearch();
          }}
        >
          다른 일자리 더 찾기
        </button>
      </div>
    );
  }

  /* ── 빈 결과(목업: 🔍 큰 아이콘 + 조건 완화 안내) ── */
  if (recommendations.length === 0) {
    return (
      <div className="state-hero" role="status" aria-live="polite">
        <div className="state-hero-icon" aria-hidden="true">
          🔍
        </div>
        <p className="state-hero-title">지금은 가까운 일이 없어요</p>
        <p className="state-hero-sub">조건을 바꾸면 더 많은 일자리를 찾을 수 있어요</p>
        <button
          type="button"
          className="touch-btn"
          style={{ marginTop: '0.5rem' }}
          onClick={() => {
            if (onRestart) onRestart();
            else void runSearch();
          }}
        >
          조건 바꿔 다시 찾기
        </button>
      </div>
    );
  }

  /* ── 후보 카드(한 화면 1장 강조 + 좌우 넘김) ── */
  return (
    <section aria-labelledby="match-results-heading">
      <h2 id="match-results-heading" style={{ fontSize: '1.5rem', textAlign: 'center' }}>
        맞는 일자리 {recommendations.length}곳
      </h2>

      {recommendations.length > 1 && (
        <div className="card-dots" aria-hidden="true">
          {recommendations.map((r, i) => (
            <span key={r.job.job_id} className={`card-dot${i === active ? ' active' : ''}`} />
          ))}
        </div>
      )}

      {current && (
        <BigJobCard
          rec={current}
          applying={applying}
          total={recommendations.length}
          onApply={() => {
            // 바로 신청하지 않고 확인 모달을 띄운다(오터치 방지).
            vibrate(HAPTIC.select);
            setConfirmTarget(current);
          }}
        />
      )}

      {recommendations.length > 1 && (
        <div className="card-nav" role="group" aria-label="추천 카드 넘기기">
          <button
            type="button"
            className="touch-btn secondary"
            onClick={() => setActive((i) => Math.max(0, i - 1))}
            disabled={active === 0}
            aria-label="이전 추천 보기"
          >
            ← 이전
          </button>
          <button
            type="button"
            className="touch-btn secondary"
            onClick={() => setActive((i) => Math.min(recommendations.length - 1, i + 1))}
            disabled={active >= recommendations.length - 1}
            aria-label="다음 추천 보기"
          >
            다음 →
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="voice-error">
          {error}
        </p>
      )}

      <button
        type="button"
        className="touch-btn secondary"
        onClick={() => {
          if (onRestart) onRestart();
          else void runSearch();
        }}
      >
        조건 바꿔 다시 찾기
      </button>

      {/* 신청 확인 모달(목업 "신청 확인 팝업") — ✋ 이 일을 신청할까요? */}
      <ConfirmModal
        open={confirmTarget !== null}
        icon="✋"
        busy={applying}
        title="이 일을 신청할까요?"
        summary={confirmTarget ? <JobSummary rec={confirmTarget} /> : null}
        confirmLabel={applying ? '신청 중…' : '네, 신청할게요'}
        cancelLabel="다시 볼게요"
        onConfirm={() => {
          if (confirmTarget) void handleApply(confirmTarget);
        }}
        onCancel={() => {
          if (!applying) setConfirmTarget(null);
        }}
      />
    </section>
  );
}

/** 신청 확인 모달용 일자리 요약(서버값 그대로 표시 — 클라 계산 없음). */
function JobSummary({ rec }: { rec: MatchRecommendation }) {
  const j = rec.job;
  const parts: string[] = [];
  if (j.work_date) parts.push(`🗓 ${j.work_date}${j.start_time ? ` ${j.start_time}` : ''}`);
  if (j.pickup_required) parts.push('🚐 픽업');
  if (typeof j.wage_per_day === 'number') {
    parts.push(`💰 ${j.wage_per_day.toLocaleString('ko-KR')}원`);
  }
  return (
    <>
      <div style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: '0.4rem' }}>
        {j.title ?? '신청하실 일자리'}
      </div>
      <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--faint)', lineHeight: 1.6 }}>
        {parts.join(' · ')}
      </div>
    </>
  );
}

/** apply 실패 상태코드를 시니어 친화 메시지로(§M4.4.2 상태코드). */
function applyErrorMessage(err: ApiError): string {
  switch (err.status) {
    case 409:
      return '아쉽지만 방금 정원이 찼거나 마감되었어요. 다른 일자리를 찾아볼게요.';
    case 410:
      return '이 추천은 시간이 지나 만료되었어요. 다시 찾아주세요.';
    case 422:
      return '지금은 신청 조건이 맞지 않아요. 다른 일자리를 찾아볼게요.';
    case 404:
      return '해당 일자리를 찾을 수 없어요. 다시 찾아주세요.';
    default:
      return err.message;
  }
}
