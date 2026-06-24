'use client';

import { useCallback, useEffect, useRef } from 'react';

/**
 * 공용 확인 모달 (목업 docs/구인자 앱 목업.dc.html — 후보 확정·공고 종료·근무 완료 확인).
 *
 * 접근성: role=dialog · aria-modal · 제목 aria-labelledby · 본문 aria-describedby ·
 *   Esc/오버레이 클릭 닫기 · 포커스 트랩(Tab 순환) · 열릴 때 실행 버튼에 포커스 ·
 *   닫힐 때 호출자로 포커스 복귀. 파괴적 동작(공고 종료)은 적색 `.btn.danger-solid`.
 *
 * 표시 시 navigator.vibrate 햅틱(기존 패턴 유지).
 */

export interface ConfirmModalProps {
  /** 열림 여부(false면 렌더하지 않음). */
  open: boolean;
  /** 제목(예: "이 후보를 확정할까요?"). */
  title: string;
  /** 보조 설명(선택). */
  description?: string;
  /** 실행 버튼 라벨. */
  confirmLabel: string;
  /** 취소 버튼 라벨(기본 "취소"). */
  cancelLabel?: string;
  /** 파괴적 동작이면 실행 버튼 적색(공고 종료 등). */
  destructive?: boolean;
  /** 실행 버튼 비활성/진행 중. */
  busy?: boolean;
  /** 실행. */
  onConfirm: () => void;
  /** 취소/닫기. */
  onCancel: () => void;
}

export default function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = '취소',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  // 열릴 때: 햅틱 + 현재 포커스 저장 + 실행 버튼에 포커스
  useEffect(() => {
    if (!open) return;
    prevFocusRef.current =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(20);
    }
    const t = setTimeout(() => confirmRef.current?.focus(), 0);
    return () => {
      clearTimeout(t);
      // 닫힐 때 호출자로 포커스 복귀
      prevFocusRef.current?.focus?.();
    };
  }, [open]);

  // 포커스 트랩 + Esc 닫기
  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
        return;
      }
      if (e.key !== 'Tab') return;
      const root = sheetRef.current;
      if (!root) return;
      const focusables = root.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [onCancel],
  );

  if (!open) return null;

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={sheetRef}
        className="modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        aria-describedby={description ? 'confirm-modal-desc' : undefined}
        onKeyDown={onKeyDown}
      >
        <h2 id="confirm-modal-title" className="modal-title">
          {title}
        </h2>
        {description && (
          <p id="confirm-modal-desc" className="modal-desc">
            {description}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="btn neutral" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={`btn primary-wide${destructive ? ' danger-solid' : ''}`}
            onClick={onConfirm}
            disabled={busy}
            aria-busy={busy}
          >
            {busy ? '처리 중…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
