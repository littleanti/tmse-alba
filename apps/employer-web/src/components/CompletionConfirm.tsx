'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  completionConfirm,
  getCompletionProof,
  ApiError,
  type CompletionConfirmResponse,
  type CompletionProofResponse,
  type VerificationSignals,
} from '@/lib/api';
import ConfirmModal from './ConfirmModal';

/**
 * 구인자 근무 완료 전자확인 화면 (03_IMPL §M5.7.2, §M5.4.4).
 *
 * 흐름: (주입 applicationId 자동 조회 | 폴백 입력) → 출근 신호 요약(GET completion-proof)
 *       → 대형 "근무 완료 확인" 버튼 → 확인 모달 → POST completion-confirm
 *       → 확인 직후 검증 점수/상태(verified/대기) 피드백.
 * 멱등: 200/409(이미 확인) 모두 동일 "확인됨" UI(03_IMPL §M5.7.2).
 *
 * page.tsx 드릴다운에서 applicationId/onBack 을 주입하면 입력 없이 자동 조회한다.
 */

const STATUS_VIEW: Record<
  CompletionProofResponse['status'],
  { label: string; icon: string; cls: string }
> = {
  verified: { label: '근무 완료 확인됨 (지급 예정)', icon: '✅', cls: 'status-ok' },
  pending_auto_retry: { label: '검증 대기 중 (신호 보강 후 재확인)', icon: '⏳', cls: '' },
  pending: { label: '출근 기록 대기 중', icon: '⏳', cls: '' },
  rejected_or_no_show: { label: '미확인 / 미출근', icon: '⚠️', cls: 'status-err' },
};

function SignalBars({ s }: { s: VerificationSignals }) {
  const rows: { label: string; v: number }[] = [
    { label: 'QR/NFC', v: s.qrNfc },
    { label: '위치(지오펜스)', v: s.geofence },
    { label: '시간대', v: s.timeWindow },
    { label: '구인자 확인', v: s.employerConfirm },
  ];
  return (
    <ul className="signal-list">
      {rows.map((r) => (
        <li key={r.label} className="signal-row">
          <span className="signal-label">{r.label}</span>
          <span
            className="signal-bar"
            role="progressbar"
            aria-valuenow={Math.round(r.v * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${r.label} 신호 ${Math.round(r.v * 100)}%`}
          >
            <span className="signal-fill" style={{ width: `${Math.round(r.v * 100)}%` }} />
          </span>
          <span className="signal-val">{Math.round(r.v * 100)}</span>
        </li>
      ))}
    </ul>
  );
}

export interface CompletionConfirmProps {
  /** page.tsx 드릴다운에서 주입하는 신청 ID. */
  applicationId?: string;
  /** 목록으로 돌아가기. */
  onBack?: () => void;
}

export default function CompletionConfirm({ applicationId: injectedAppId, onBack }: CompletionConfirmProps = {}) {
  const [appIdInput, setAppIdInput] = useState('');
  const [applicationId, setApplicationId] = useState('');
  const [proof, setProof] = useState<CompletionProofResponse | null>(null);
  const [proofMsg, setProofMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const [confirmBusy, setConfirmBusy] = useState(false);
  const [result, setResult] = useState<CompletionConfirmResponse | null>(null);
  const [confirmErr, setConfirmErr] = useState('');
  const [note, setNote] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const loadProof = useCallback(async (id: string) => {
    setLoading(true);
    setProofMsg('');
    try {
      const res = await getCompletionProof(id);
      setProof(res);
    } catch (err) {
      setProof(null);
      if (err instanceof ApiError && err.status === 404) {
        setProofMsg('아직 출근 신호가 없습니다. 시니어 출근 후 표시됩니다.');
      } else if (err instanceof ApiError && err.status === 403) {
        setProofMsg('본인 공고의 신청만 조회할 수 있습니다.');
      } else {
        setProofMsg('현황을 불러오지 못했습니다.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // 주입된 applicationId 자동 조회(드릴다운 진입).
  useEffect(() => {
    if (!injectedAppId) return;
    setApplicationId(injectedAppId);
    setResult(null);
    setConfirmErr('');
    void loadProof(injectedAppId);
  }, [injectedAppId, loadProof]);

  function handleLoad(e: React.FormEvent) {
    e.preventDefault();
    const id = appIdInput.trim();
    if (!id) return;
    setApplicationId(id);
    setResult(null);
    setConfirmErr('');
    void loadProof(id);
  }

  async function doConfirm() {
    if (!applicationId) return;
    setConfirmBusy(true);
    setConfirmErr('');
    try {
      const res = await completionConfirm(applicationId, true, note.trim() || undefined);
      setResult(res);
      void loadProof(applicationId);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([40, 30, 40]);
      }
    } catch (err) {
      // 멱등: 409(이미 확인)도 "확인됨"으로 처리(§M5.7.2).
      if (err instanceof ApiError && err.status === 409) {
        void loadProof(applicationId);
        setConfirmErr('');
        setResult({
          applicationId,
          employerConfirmRecorded: true,
          proof: proof
            ? {
                verificationScore: proof.verificationScore,
                status: proof.status === 'pending' ? 'pending_auto_retry' : proof.status,
                signals: proof.signals,
              }
            : {
                verificationScore: 0,
                status: 'pending_auto_retry',
                signals: { qrNfc: 0, geofence: 0, timeWindow: 0, employerConfirm: 1 },
              },
        });
      } else {
        setConfirmErr(confirmError(err));
      }
    } finally {
      setConfirmBusy(false);
      setModalOpen(false);
    }
  }

  const sv = proof ? STATUS_VIEW[proof.status] : null;

  return (
    <section aria-labelledby="confirm-heading">
      <h2 id="confirm-heading" className="section-title">
        근무 완료 확인
      </h2>

      {/* 폴백: applicationId 미주입 시 입력 폼 */}
      {!injectedAppId && (
        <>
          <p className="field-hint">
            시니어의 신청 번호(Application ID)를 입력하면 출근 신호를 확인하고 근무 완료를 전자확인할 수 있어요.
          </p>
          <form onSubmit={handleLoad}>
            <div className="field">
              <label className="field-label" htmlFor="confirm-app-id">
                신청 번호 (Application ID)
              </label>
              <input
                id="confirm-app-id"
                className="text-input"
                value={appIdInput}
                placeholder="예: a1b2c3d4-..."
                onChange={(e) => setAppIdInput(e.target.value)}
                inputMode="text"
                autoComplete="off"
              />
            </div>
            <button type="submit" className="btn" disabled={!appIdInput.trim() || loading} aria-busy={loading}>
              {loading ? '불러오는 중…' : '출근 신호 보기'}
            </button>
          </form>
        </>
      )}

      {injectedAppId && loading && !proof && (
        <p role="status" aria-live="polite" className="field-hint">
          출근 신호를 불러오는 중입니다…
        </p>
      )}

      {applicationId && (
        <div style={{ marginTop: injectedAppId ? 0 : '1.25rem' }}>
          {/* 근무 확인 완료(또는 멱등 확인됨) → 완료 히어로 + 상세 */}
          {result ? (
            <>
              <div className="status-hero" role="status" aria-live="assertive">
                <div className="status-hero-icon" aria-hidden="true">
                  ✅
                </div>
                <p className="status-hero-title">근무 완료가 확인됐어요</p>
              </div>
              <section className="card">
                <ul className="detail-list">
                  <li>
                    <span className="dl-label">검증 점수</span>
                    <span className="dl-value">{(result.proof.verificationScore * 100).toFixed(0)}점</span>
                  </li>
                  <li>
                    <span className="dl-label">상태</span>
                    <span className="dl-value accent">
                      {STATUS_VIEW[result.proof.status]?.label ?? result.proof.status}
                    </span>
                  </li>
                  <li>
                    <span className="dl-label">지급</span>
                    <span className="dl-value">
                      {result.proof.status === 'verified' ? '지급 예정' : '검증 후 지급'}
                    </span>
                  </li>
                </ul>
              </section>
              {onBack && (
                <button type="button" className="btn neutral" onClick={onBack} style={{ marginTop: '0.5rem' }}>
                  근무자 목록으로
                </button>
              )}
            </>
          ) : (
            <>
              {/* 출근 신호 요약 카드 */}
              <section className="card" aria-labelledby="signal-heading">
                <h3 id="signal-heading" style={{ margin: '0 0 0.75rem', fontSize: '1.1rem', fontWeight: 800 }}>
                  출근 신호 요약
                </h3>
                {proof ? (
                  <>
                    <p
                      className={sv?.cls}
                      style={{ fontSize: '1.15rem', fontWeight: 800, margin: '0 0 0.75rem' }}
                    >
                      <span aria-hidden="true">{sv?.icon} </span>
                      {sv?.label ?? proof.status} · 점수 {(proof.verificationScore * 100).toFixed(0)}
                    </p>
                    <SignalBars s={proof.signals} />
                  </>
                ) : (
                  <p className="field-hint" style={{ margin: 0 }}>
                    {proofMsg || '출근 신호가 아직 없습니다.'}
                  </p>
                )}
              </section>

              {/* 미출근 경고(있으면) */}
              {proof?.status === 'rejected_or_no_show' && (
                <div className="warn-card" role="status" aria-live="polite">
                  <span className="warn-card-emoji" aria-hidden="true">
                    ⚠️
                  </span>
                  <span>
                    출근 신호가 부족해 미출근으로 보입니다. 시니어 출근을 확인한 뒤 근무 완료를 확인해
                    주세요.
                  </span>
                </div>
              )}

              {/* 근무 완료 확인 입력 */}
              <section className="card" aria-labelledby="do-confirm-heading">
                <h3
                  id="do-confirm-heading"
                  style={{ margin: '0 0 0.75rem', fontSize: '1.1rem', fontWeight: 800 }}
                >
                  근무 완료 확인
                </h3>
                <div className="field">
                  <label className="field-label" htmlFor="confirm-note">
                    메모 (선택)
                  </label>
                  <input
                    id="confirm-note"
                    className="text-input"
                    value={note}
                    placeholder="예: 정상 근무 완료"
                    maxLength={200}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-lg"
                  onClick={() => setModalOpen(true)}
                  disabled={confirmBusy}
                  aria-busy={confirmBusy}
                >
                  {confirmBusy ? '확인 중…' : '✔ 근무 완료 확인'}
                </button>
                {confirmErr && (
                  <p role="alert" className="status-err" style={{ marginTop: '0.75rem' }}>
                    {confirmErr}
                  </p>
                )}
              </section>

              {onBack && (
                <button type="button" className="btn neutral" onClick={onBack} style={{ marginTop: '0.5rem' }}>
                  근무자 목록으로
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* 근무 완료 확인 모달 */}
      <ConfirmModal
        open={modalOpen}
        title="근무 완료를 확인할까요?"
        description="확인하면 지급 절차가 진행됩니다. 확인 후에는 되돌릴 수 없어요."
        confirmLabel="근무 완료 확인"
        busy={confirmBusy}
        onCancel={() => setModalOpen(false)}
        onConfirm={() => void doConfirm()}
      />
    </section>
  );
}

function confirmError(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.status) {
      case 403:
        return '본인 공고의 신청만 확인할 수 있습니다.';
      case 404:
        return '신청 또는 공고를 찾을 수 없습니다. 신청 번호를 확인해 주세요.';
      default:
        return err.message;
    }
  }
  return '근무 완료 확인에 실패했습니다.';
}
