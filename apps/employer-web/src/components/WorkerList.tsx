'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getJobWorkers,
  ApiError,
  type JobWorker,
  type ApplicationStatus,
  type ProofStatus,
} from '@/lib/api';

/**
 * 공고별 근무자 목록 (03_IMPL §M4.8.3 / 목업 "오늘 근무자").
 * GET /v3/jobs/{id}/workers → 근무자 행(마스킹 이름·상태·proof 배지). 탭하면 onSelect(applicationId).
 * 신청 번호 직접 입력 없이 근무 확인 드릴다운으로 진입할 수 있게 한다.
 *
 * 접근성: 큰 터치영역, aria-live 로딩/에러, 색+아이콘 이중표기(상태/이니셜 아바타).
 */

interface WorkerView {
  label: string;
  icon: string;
  cls: 'ok' | 'info' | 'warn' | 'danger';
  /** 근무 확인 가능(확정·미검증) 상태면 CTA 노출. */
  actionable: boolean;
}

/** application.status + proof.status 를 시니어 친화 상태 문구로 합성. */
function workerView(status: ApplicationStatus, proof: ProofStatus | null): WorkerView {
  if (status === 'no_show') {
    return { label: '미출근', icon: '⚠️', cls: 'danger', actionable: false };
  }
  if (status === 'completed' || proof === 'verified') {
    return { label: '근무 완료 확인됨', icon: '✅', cls: 'ok', actionable: false };
  }
  if (proof === 'rejected_or_no_show') {
    return { label: '미확인 / 미출근', icon: '⚠️', cls: 'danger', actionable: true };
  }
  if (proof === 'pending_auto_retry') {
    return { label: '검증 대기 중', icon: '⏳', cls: 'warn', actionable: true };
  }
  if (proof === 'pending') {
    return { label: '출근 기록 대기', icon: '⏳', cls: 'warn', actionable: true };
  }
  // 확정 + 증빙 없음 → 근무 확인 대기
  return { label: '근무 확인 대기', icon: '🟢', cls: 'info', actionable: true };
}

export interface WorkerListProps {
  jobId: string;
  /** 신청 선택 시 호출(근무 확인 / 지급 드릴다운). */
  onSelect: (applicationId: string) => void;
  /** 헤더 카피(탭별로 다름). */
  subtitle?: string;
  /** 표시할 근무자를 거르는 선택 필터(예: 지급 탭은 완료만). */
  filter?: (w: JobWorker) => boolean;
}

export default function WorkerList({ jobId, onSelect, subtitle, filter }: WorkerListProps) {
  const [workers, setWorkers] = useState<JobWorker[] | null>(null);
  const [headcount, setHeadcount] = useState(0);
  const [confirmedCount, setConfirmedCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!jobId) return;
    setLoading(true);
    setError('');
    try {
      const res = await getJobWorkers(jobId);
      setWorkers(res.workers);
      setHeadcount(res.headcount);
      setConfirmedCount(res.confirmedCount);
    } catch (err) {
      setError(err instanceof ApiError ? workersError(err) : '근무자 목록을 불러오지 못했습니다.');
      setWorkers(null);
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = workers ? (filter ? workers.filter(filter) : workers) : null;

  return (
    <section aria-labelledby="workerlist-heading">
      <h2 id="workerlist-heading" className="section-title">
        근무자
      </h2>
      <p className="field-hint">
        {subtitle ?? '근무자를 눌러 근무 완료를 확인하세요.'}
        {workers ? ` · 확정 ${confirmedCount} / ${headcount}명` : ''}
      </p>

      {loading && !workers && (
        <p role="status" aria-live="polite" className="empty-state">
          <span className="empty-state-emoji" aria-hidden="true">
            ⏳
          </span>
          <span>근무자를 불러오는 중입니다…</span>
        </p>
      )}

      {error && (
        <div role="alert" aria-live="assertive">
          <p className="status-err" style={{ marginBottom: '0.75rem' }}>
            {error}
          </p>
          <button type="button" className="btn neutral" onClick={() => void load()}>
            다시 시도
          </button>
        </div>
      )}

      {visible && visible.length === 0 && !error && (
        <div className="empty-state">
          <span className="empty-state-emoji" aria-hidden="true">
            👥
          </span>
          <span className="empty-state-title">표시할 근무자가 없습니다</span>
          <span>확정된 근무자가 생기면 여기에 표시됩니다.</span>
        </div>
      )}

      {visible && visible.length > 0 && (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {visible.map((w) => {
            const v = workerView(w.applicationStatus, w.proofStatus);
            const initial = w.seniorMaskedName.trim().charAt(0) || '○';
            return (
              <li key={w.applicationId}>
                <button
                  type="button"
                  className="worker-row"
                  onClick={() => onSelect(w.applicationId)}
                  aria-label={`${w.seniorMaskedName}, ${v.label}`}
                >
                  <span
                    className={`worker-avatar${v.cls === 'danger' || v.cls === 'warn' ? ' muted' : ''}`}
                    aria-hidden="true"
                  >
                    {initial}
                  </span>
                  <span className="worker-body">
                    <span className="worker-name">{w.seniorMaskedName}</span>
                    <span className={`worker-status ${v.cls}`}>
                      <span aria-hidden="true">{v.icon}</span> {v.label}
                    </span>
                  </span>
                  {v.actionable ? (
                    <span className="status-badge badge-open">근무 확인</span>
                  ) : (
                    <span className="worker-chevron" aria-hidden="true">
                      ›
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function workersError(err: ApiError): string {
  switch (err.status) {
    case 403:
      return '본인 공고만 조회할 수 있습니다.';
    case 404:
      return '해당 공고를 찾을 수 없습니다.';
    default:
      return err.message;
  }
}
