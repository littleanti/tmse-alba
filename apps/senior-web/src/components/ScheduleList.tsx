'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  listMySchedule,
  cancelApplication,
  ApiError,
  type ScheduleItem,
} from '@/lib/api';
import { speak, vibrate, HAPTIC } from '@/lib/a11y';
import ConfirmModal from '@/components/ConfirmModal';

/**
 * 내 일정 — 신청/확정 목록 (GET /v3/me/applications).
 * - 확정✓ / 자리확인중⏳ 배지(색+아이콘 이중표기).
 * - 확정 건: '🚌 통근·출근 보기'(→/commute) CTA.
 * - '오늘 못 가요': 취소 사유 칩 + ConfirmModal(파괴적) → POST /v3/applications/{id}/cancel.
 * - 빈 목록/로딩/에러는 aria-live 로 안내.
 *
 * 비즈니스 룰/금액은 서버 계산값을 그대로 표기한다(클라 계산 금지).
 */

const WORK_TYPE_LABELS: Record<string, string> = {
  harvest: '수확',
  sorting: '선별',
  cleaning: '청소',
  dishwashing: '설거지',
  packing: '포장',
  etc: '기타',
};

/** 취소 사유 칩(카테고리). 백엔드는 자유텍스트/카테고리 모두 허용. */
const CANCEL_REASONS: { value: string; label: string; icon: string }[] = [
  { value: 'sick', label: '몸이 아파요', icon: '🤒' },
  { value: 'family', label: '집안일', icon: '🏠' },
  { value: 'transport', label: '교통 문제', icon: '🚌' },
  { value: 'other', label: '그 외', icon: '🙂' },
];

function workTypeLabel(code: string): string {
  return WORK_TYPE_LABELS[code] ?? code;
}

function formatWage(won: number): string {
  return `${won.toLocaleString('ko-KR')}원`;
}

/** YYYY-MM-DD → 'M월 D일' (시니어 친화 표기). */
function formatDate(ymd: string): string {
  const [, m, d] = ymd.split('-');
  if (!m || !d) return ymd;
  return `${Number(m)}월 ${Number(d)}일`;
}

export default function ScheduleList({ ttsEnabled = false }: { ttsEnabled?: boolean }) {
  const [items, setItems] = useState<ScheduleItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 취소 모달 상태
  const [cancelTarget, setCancelTarget] = useState<ScheduleItem | null>(null);
  const [cancelReason, setCancelReason] = useState<string | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listMySchedule();
      setItems(res.applications);
    } catch (e) {
      setItems(null);
      setError(
        e instanceof ApiError
          ? e.message
          : '일정을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // 토스트 자동 사라짐
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  function openCancel(item: ScheduleItem) {
    setCancelTarget(item);
    setCancelReason(null);
  }

  function closeCancel() {
    if (cancelBusy) return;
    setCancelTarget(null);
    setCancelReason(null);
  }

  async function confirmCancel() {
    if (!cancelTarget) return;
    setCancelBusy(true);
    try {
      await cancelApplication(cancelTarget.applicationId, cancelReason ?? undefined);
      vibrate(HAPTIC.success);
      setToast('사정을 알렸어요. 다음 일자리에 불이익이 적어요.');
      speak('사정을 알렸습니다.', ttsEnabled);
      setCancelTarget(null);
      setCancelReason(null);
      await load();
    } catch (e) {
      vibrate(HAPTIC.error);
      setToast(
        e instanceof ApiError
          ? e.message
          : '취소하지 못했어요. 잠시 후 다시 시도해 주세요.',
      );
    } finally {
      setCancelBusy(false);
    }
  }

  if (loading) {
    return (
      <p role="status" aria-live="polite" style={{ fontSize: '1.3rem' }}>
        일정을 불러오는 중입니다…
      </p>
    );
  }

  if (error) {
    return (
      <div role="alert" aria-live="assertive">
        <div className="state-hero">
          <div className="state-hero-icon warn" aria-hidden="true">
            📡
          </div>
          <p className="state-hero-title">{error}</p>
        </div>
        <button type="button" className="touch-btn secondary" onClick={() => void load()}>
          🔄 다시 불러오기
        </button>
      </div>
    );
  }

  if (!items || items.length === 0) {
    return (
      <div role="status" aria-live="polite" className="state-hero">
        <div className="state-hero-icon" aria-hidden="true">
          🗓️
        </div>
        <p className="state-hero-title">아직 신청한 일이 없어요</p>
        <p className="state-hero-sub">일자리를 찾아 신청하면 여기에 표시돼요</p>
        <Link href="/voice" className="touch-btn" style={{ marginTop: '0.5rem' }}>
          <span aria-hidden="true">🎙️</span> 말로 일자리 찾기
        </Link>
      </div>
    );
  }

  return (
    <>
      <ul
        aria-label="내 일정 목록"
        aria-live="polite"
        style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '1rem' }}
      >
        {items.map((item) => {
          const confirmed = item.status === 'confirmed';
          return (
            <li key={item.applicationId}>
              <div className={`schedule-card${confirmed ? ' confirmed' : ''}`}>
                <div className="schedule-card-head">
                  <span className={`status-badge ${item.status}`}>
                    {confirmed ? '확정 ✓' : '자리 확인 중 ⏳'}
                  </span>
                  <span className="schedule-card-when">{formatDate(item.job.workDate)}</span>
                </div>
                <h3 className="schedule-card-title">
                  {item.job.startTime} · {item.job.title || workTypeLabel(item.job.workType)}
                </h3>
                <p className="schedule-card-row">
                  <span className="schedule-row-icon" aria-hidden="true">
                    💰
                  </span>
                  일당 {formatWage(item.job.wagePerDay)}
                </p>
                {item.job.pickupRequired ? (
                  <p className="schedule-card-row">
                    <span className="schedule-row-icon" aria-hidden="true">
                      🚐
                    </span>
                    픽업 있음
                    {item.job.siteAddress ? ` · ${item.job.siteAddress}` : ''}
                  </p>
                ) : item.job.siteAddress ? (
                  <p className="schedule-card-row">
                    <span className="schedule-row-icon" aria-hidden="true">
                      📍
                    </span>
                    {item.job.siteAddress}
                  </p>
                ) : null}

                {confirmed ? (
                  <div className="schedule-card-actions">
                    <Link
                      href={`/commute?applicationId=${encodeURIComponent(item.applicationId)}`}
                      className="touch-btn"
                    >
                      <span aria-hidden="true">🚌</span> 통근·출근 보기
                    </Link>
                    <button
                      type="button"
                      className="touch-btn secondary"
                      onClick={() => openCancel(item)}
                    >
                      오늘 못 가요
                    </button>
                  </div>
                ) : (
                  <div className="schedule-card-actions">
                    <p className="schedule-card-note">
                      구인자가 확인하면 문자로 알려드려요
                    </p>
                    <button
                      type="button"
                      className="touch-btn secondary"
                      onClick={() => openCancel(item)}
                    >
                      신청 취소
                    </button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmModal
        open={cancelTarget !== null}
        icon="🙏"
        destructive
        busy={cancelBusy}
        title="오늘 못 가시나요?"
        description="왜 못 가시는지 알려주시면 다음 일자리에 불이익이 적어요. (선택)"
        summary={
          cancelTarget ? (
            <>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, marginBottom: '0.5rem' }}>
                {cancelTarget.job.title || workTypeLabel(cancelTarget.job.workType)}
              </div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--faint)' }}>
                {formatDate(cancelTarget.job.workDate)} {cancelTarget.job.startTime}
                {cancelTarget.job.pickupRequired ? ' · 🚐 픽업' : ''}
              </div>
              <div
                className="reason-chip-group"
                role="radiogroup"
                aria-label="취소 사유"
                style={{ marginTop: '0.9rem' }}
              >
                {CANCEL_REASONS.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    role="radio"
                    aria-checked={cancelReason === r.value}
                    className="chip"
                    disabled={cancelBusy}
                    onClick={() =>
                      setCancelReason((prev) => (prev === r.value ? null : r.value))
                    }
                  >
                    <span aria-hidden="true">{r.icon}</span> {r.label}
                  </button>
                ))}
              </div>
            </>
          ) : null
        }
        confirmLabel="사정 알리기"
        cancelLabel="그냥 갈게요"
        onConfirm={() => void confirmCancel()}
        onCancel={closeCancel}
      />

      {toast ? (
        <div className="toast ok" role="status" aria-live="polite">
          <span className="toast-icon" aria-hidden="true">
            ✅
          </span>
          {toast}
        </div>
      ) : null}
    </>
  );
}
