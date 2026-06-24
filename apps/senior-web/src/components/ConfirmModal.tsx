'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { vibrate, HAPTIC } from '@/lib/a11y';

/**
 * 공용 확인 모달 (방향 A).
 * - role="dialog" + aria-modal, 포커스 트랩, Esc/오버레이 클릭으로 닫기.
 * - 파괴적(취소/로그아웃) 확정 버튼은 적색(danger).
 * - 열릴 때 navigator.vibrate 로 가벼운 햅틱(시니어 오터치 인지 보조).
 *
 * 오터치 방지를 위해 확인/취소 두 큰 버튼을 세로로 제공한다.
 */
export interface ConfirmModalProps {
  open: boolean;
  /** 헤더 아이콘(이모지). 없으면 ✋. */
  icon?: string;
  title: string;
  /** 부가 설명(선택). */
  description?: ReactNode;
  /** 요약 박스(선택, 일자리 정보 등). */
  summary?: ReactNode;
  /** 확정 버튼 라벨. */
  confirmLabel: string;
  /** 취소(닫기) 버튼 라벨. */
  cancelLabel?: string;
  /** 확정 버튼을 적색(파괴적)으로. */
  destructive?: boolean;
  /** 확정 버튼 비활성(진행 중 등). */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmModal({
  open,
  icon,
  title,
  description,
  summary,
  confirmLabel,
  cancelLabel = '그냥 있을게요',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  // 열릴 때: 햅틱 + 첫 버튼 포커스
  useEffect(() => {
    if (!open) return;
    vibrate(HAPTIC.select);
    // 다음 틱에 포커스(렌더 후)
    const id = window.setTimeout(() => confirmBtnRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open]);

  // Esc 닫기 + 바디 스크롤 잠금
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
      // 포커스 트랩(Tab 순환)
      if (e.key === 'Tab' && sheetRef.current) {
        const focusables = sheetRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        // 오버레이(시트 바깥) 클릭 시 닫기
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={sheetRef}
        className="modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
      >
        <div className={`modal-icon${destructive ? ' danger' : ''}`} aria-hidden="true">
          {icon ?? '✋'}
        </div>
        <h2 id="confirm-modal-title" className="modal-title">
          {title}
        </h2>
        {description ? <p className="modal-body">{description}</p> : null}
        {summary ? <div className="modal-summary">{summary}</div> : null}
        <div className="modal-actions">
          <button
            ref={confirmBtnRef}
            type="button"
            className={`touch-btn${destructive ? ' danger' : ''}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            className="touch-btn secondary"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
