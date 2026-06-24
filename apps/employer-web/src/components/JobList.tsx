'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  listMyJobs,
  ApiError,
  type JobSummary,
  type JobStatus,
  type JobWorkType,
} from '@/lib/api';

/**
 * 내 공고 목록 (03_IMPL §M2.8 / 목업 "내 공고 목록").
 * GET /v3/jobs/mine → 상태 배지·확정 N/M·날짜. 탭하면 onSelect(jobId) 로 드릴다운.
 * 번호 직접 입력 없이 목록에서 진입할 수 있게 한다(시니어 친화 IA).
 *
 * 접근성: 큰 터치영역, aria-live 로딩/에러, 색+아이콘 이중표기(상태 배지).
 */

const STATUS_VIEW: Record<JobStatus, { label: string; icon: string; cls: string }> = {
  open: { label: '모집 중', icon: '🟢', cls: 'badge-open' },
  matching: { label: '매칭 중', icon: '🔵', cls: 'badge-matching' },
  filled: { label: '정원 충족', icon: '🟣', cls: 'badge-filled' },
  done: { label: '완료', icon: '⚫', cls: 'badge-done' },
  cancelled: { label: '종료됨', icon: '🔴', cls: 'badge-cancelled' },
};

const WORK_TYPE_LABEL: Record<JobWorkType, string> = {
  harvest: '수확',
  sorting: '선별',
  cleaning: '청소',
  dishwashing: '설거지',
  packing: '포장',
  etc: '기타',
};

function formatDate(workDate: string, startTime: string): string {
  // YYYY-MM-DD → M월 D일 + 오전/오후
  const [, m, d] = workDate.split('-');
  const month = Number(m);
  const day = Number(d);
  const hour = Number(startTime.split(':')[0]);
  const ampm = Number.isFinite(hour) ? (hour < 12 ? '오전' : '오후') : '';
  if (!month || !day) return workDate;
  return `${month}월 ${day}일${ampm ? ` ${ampm}` : ''}`;
}

export interface JobListProps {
  /** 공고 선택 시 호출(추천·확정 또는 근무 확인 드릴다운). */
  onSelect: (jobId: string) => void;
  /** 헤더 카피(탭별로 다름). */
  subtitle?: string;
  /** 표시할 공고를 거르는 선택 필터(예: 근무 확인 탭은 매칭/충족/완료만). */
  filter?: (job: JobSummary) => boolean;
}

export default function JobList({ onSelect, subtitle, filter }: JobListProps) {
  const [jobs, setJobs] = useState<JobSummary[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listMyJobs();
      setJobs(res.jobs);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : '공고 목록을 불러오지 못했습니다.',
      );
      setJobs(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = jobs ? (filter ? jobs.filter(filter) : jobs) : null;

  return (
    <section aria-labelledby="joblist-heading">
      <h2 id="joblist-heading" className="section-title">
        내 공고
      </h2>
      <p className="field-hint">{subtitle ?? '공고를 눌러 추천·확정으로 이동하세요.'}</p>

      {loading && !jobs && (
        <p role="status" aria-live="polite" className="empty-state">
          <span className="empty-state-emoji" aria-hidden="true">
            ⏳
          </span>
          <span>공고를 불러오는 중입니다…</span>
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
            📭
          </span>
          <span className="empty-state-title">아직 등록한 공고가 없습니다</span>
          <span>공고 등록 탭에서 새 공고를 만들어 보세요.</span>
        </div>
      )}

      {visible && visible.length > 0 && (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {visible.map((job) => {
            const st = STATUS_VIEW[job.status] ?? {
              label: job.status,
              icon: '•',
              cls: '',
            };
            return (
              <li key={job.id}>
                <button
                  type="button"
                  className="list-item"
                  onClick={() => onSelect(job.id)}
                  aria-label={`${job.title}, ${st.label}, 확정 ${job.confirmedCount} / ${job.headcount}명, ${formatDate(
                    job.workDate,
                    job.startTime,
                  )}`}
                >
                  <span className="list-item-row">
                    <span className="list-item-title">
                      {job.title || WORK_TYPE_LABEL[job.workType]}
                    </span>
                    <span className={`status-badge ${st.cls}`}>
                      <span aria-hidden="true">{st.icon}</span> {st.label}
                    </span>
                  </span>
                  <span className="list-item-row">
                    <span className="list-item-date">
                      {formatDate(job.workDate, job.startTime)}
                    </span>
                    <span className="list-item-count">
                      확정 {job.confirmedCount} / {job.headcount}명
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
