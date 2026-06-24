'use client';

import { useCallback, useEffect, useState } from 'react';
import { listMyJobs, ApiError, type JobSummary } from '@/lib/api';

/**
 * 오늘 할 일 홈 요약 (목업 "오늘 할 일").
 * GET /v3/jobs/mine 의 활성 공고를 집계해 확정 대기/근무 확인 대기/지급 대기 액션카드와
 * '새 공고 등록' CTA 를 보여 준다. 목록 조회 실패 시에도 CTA 는 우아하게 노출(디그레이드).
 *
 * 집계(클라이언트 표시용 보조 — 비즈니스 금액 계산 아님):
 *  - 확정 대기   : open/matching 공고의 미충족 잔여 인원 합(headcount - confirmed, 0 이상).
 *  - 근무 확인 대기: filled/done 공고 수(근무 확인 대상이 생긴 공고).
 *  - 지급 대기   : done 공고의 확정 인원 합(지급 미리보기 대상 추정).
 *
 * 접근성: 큰 터치영역, aria-live 로딩/에러, 색+아이콘 이중표기.
 */

export interface EmployerHomeProps {
  /** '확정 대기' 카드 → 추천·확정 탭. */
  onGoReco: () => void;
  /** '근무 확인 대기' 카드 → 근무 확인 탭. */
  onGoConfirm: () => void;
  /** '지급 대기' 카드 → 지급 탭. */
  onGoPayout: () => void;
  /** '새 공고 등록' CTA → 공고 등록 폼. */
  onNewJob: () => void;
}

interface Summary {
  confirmPending: number;
  workConfirmPending: number;
  payoutPending: number;
}

function summarize(jobs: JobSummary[]): Summary {
  let confirmPending = 0;
  let workConfirmPending = 0;
  let payoutPending = 0;
  for (const j of jobs) {
    if (j.status === 'open' || j.status === 'matching') {
      confirmPending += Math.max(0, j.headcount - j.confirmedCount);
    }
    if (j.status === 'filled' || j.status === 'done') {
      workConfirmPending += 1;
    }
    if (j.status === 'done') {
      payoutPending += j.confirmedCount;
    }
  }
  return { confirmPending, workConfirmPending, payoutPending };
}

export default function EmployerHome({
  onGoReco,
  onGoConfirm,
  onGoPayout,
  onNewJob,
}: EmployerHomeProps) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(false);
  const [degraded, setDegraded] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setDegraded(false);
    try {
      const res = await listMyJobs();
      setSummary(summarize(res.jobs));
    } catch (err) {
      // 우아한 디그레이드: 요약은 비우되 CTA 는 유지.
      void (err instanceof ApiError);
      setSummary(null);
      setDegraded(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section aria-labelledby="home-heading">
      <h2 id="home-heading" className="section-title">
        오늘 할 일
      </h2>

      {loading && !summary && (
        <p role="status" aria-live="polite" className="field-hint">
          요약을 불러오는 중입니다…
        </p>
      )}

      {degraded && (
        <p role="status" aria-live="polite" className="field-hint">
          요약을 불러오지 못했어요. 아래에서 바로 새 공고를 등록할 수 있어요.
        </p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8125rem' }}>
        {summary && (
          <>
            <button type="button" className="task-card" onClick={onGoReco}>
              <span className="task-card-icon" aria-hidden="true">
                👥
              </span>
              <span className="task-card-body">
                <span className="task-card-title">확정 대기</span>
                <span className="task-card-sub">추천 후보 확인이 필요해요</span>
              </span>
              <span className="task-card-count">{summary.confirmPending}명</span>
            </button>

            <button type="button" className="task-card" onClick={onGoConfirm}>
              <span className="task-card-icon" aria-hidden="true">
                ✅
              </span>
              <span className="task-card-body">
                <span className="task-card-title">근무 확인 대기</span>
                <span className="task-card-sub">출근 신호를 확인하세요</span>
              </span>
              <span className="task-card-count">{summary.workConfirmPending}건</span>
            </button>

            <button type="button" className="task-card" onClick={onGoPayout}>
              <span className="task-card-icon" aria-hidden="true">
                💳
              </span>
              <span className="task-card-body">
                <span className="task-card-title">지급 대기</span>
                <span className="task-card-sub">부담액을 확인하세요</span>
              </span>
              <span className="task-card-count warn">{summary.payoutPending}건</span>
            </button>
          </>
        )}

        <button
          type="button"
          className="btn btn-lg"
          onClick={onNewJob}
          style={{ marginTop: '0.25rem' }}
        >
          <span aria-hidden="true">📝</span> 새 공고 등록
        </button>
      </div>
    </section>
  );
}
