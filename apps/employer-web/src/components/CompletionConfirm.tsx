'use client';

import { useCallback, useState } from 'react';
import {
  completionConfirm,
  getCompletionProof,
  ApiError,
  type CompletionConfirmResponse,
  type CompletionProofResponse,
  type VerificationSignals,
} from '@/lib/api';

/**
 * 구인자 근무 완료 전자확인 화면 (03_IMPL §M5.7.2, §M5.4.4).
 *
 * 흐름: 신청 ID 입력 → (선택) 현재 출근 신호 요약 조회(GET completion-proof)
 *       → 대형 "근무 완료 확인" 토글 → POST completion-confirm
 *       → 확인 직후 검증 점수/상태(verified/대기) 피드백.
 * 멱등: 200/409(이미 확인) 모두 동일 "확인됨" UI(03_IMPL §M5.7.2).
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

export default function CompletionConfirm() {
  const [appIdInput, setAppIdInput] = useState('');
  const [applicationId, setApplicationId] = useState('');
  const [proof, setProof] = useState<CompletionProofResponse | null>(null);
  const [proofMsg, setProofMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const [confirmBusy, setConfirmBusy] = useState(false);
  const [result, setResult] = useState<CompletionConfirmResponse | null>(null);
  const [confirmErr, setConfirmErr] = useState('');
  const [note, setNote] = useState('');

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

  function handleLoad(e: React.FormEvent) {
    e.preventDefault();
    const id = appIdInput.trim();
    if (!id) return;
    setApplicationId(id);
    setResult(null);
    setConfirmErr('');
    void loadProof(id);
  }

  async function handleConfirm() {
    if (!applicationId) return;
    setConfirmBusy(true);
    setConfirmErr('');
    try {
      const res = await completionConfirm(applicationId, true, note.trim() || undefined);
      setResult(res);
      // 확인 직후 증빙 갱신 표시
      void loadProof(applicationId);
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
                status:
                  proof.status === 'pending' ? 'pending_auto_retry' : proof.status,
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
    }
  }

  return (
    <section aria-labelledby="confirm-heading">
      <h2 id="confirm-heading" className="section-title">
        근무 완료 전자확인
      </h2>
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
        <button
          type="submit"
          className="btn"
          disabled={!appIdInput.trim() || loading}
          aria-busy={loading}
        >
          {loading ? '불러오는 중…' : '출근 신호 보기'}
        </button>
      </form>

      {applicationId && (
        <div style={{ marginTop: '1.25rem' }}>
          {/* ── 출근 신호 요약 ── */}
          <section className="card" aria-labelledby="signal-heading">
            <h3 id="signal-heading" style={{ margin: '0 0 0.75rem', fontSize: '1.1rem' }}>
              출근 신호 요약
            </h3>
            {proof ? (
              <>
                <p
                  className={STATUS_VIEW[proof.status]?.cls}
                  style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 0.75rem' }}
                >
                  <span aria-hidden="true">{STATUS_VIEW[proof.status]?.icon} </span>
                  {STATUS_VIEW[proof.status]?.label ?? proof.status} · 점수{' '}
                  {(proof.verificationScore * 100).toFixed(0)}
                </p>
                <SignalBars s={proof.signals} />
              </>
            ) : (
              <p className="field-hint" style={{ margin: 0 }}>
                {proofMsg || '출근 신호가 아직 없습니다.'}
              </p>
            )}
          </section>

          {/* ── 근무 완료 확인 ── */}
          {result ? (
            <section className="success-banner" role="status" aria-live="assertive">
              <span aria-hidden="true" style={{ fontSize: '1.8rem' }}>
                ✅
              </span>
              <div>
                <p style={{ margin: '0 0 0.25rem', fontWeight: 800, fontSize: '1.15rem' }}>
                  근무 완료가 확인되었습니다.
                </p>
                <p style={{ margin: 0, color: 'var(--muted)' }}>
                  검증 점수 {(result.proof.verificationScore * 100).toFixed(0)}점 ·{' '}
                  {STATUS_VIEW[result.proof.status]?.label ?? result.proof.status}
                  {result.proof.status === 'verified' ? ' · 지급 예정' : ''}
                </p>
              </div>
            </section>
          ) : (
            <section className="card" aria-labelledby="do-confirm-heading">
              <h3 id="do-confirm-heading" style={{ margin: '0 0 0.75rem', fontSize: '1.1rem' }}>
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
                onClick={handleConfirm}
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
          )}
        </div>
      )}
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
