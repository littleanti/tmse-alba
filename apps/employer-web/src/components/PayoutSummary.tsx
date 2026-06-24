'use client';

import { useEffect, useState } from 'react';
import { getPayoutPreview, ApiError, type PayoutPreviewResponse } from '@/lib/api';

/**
 * M6 구인자 지급 요약 화면 (03_IMPL §M6.8 구인자 앱).
 *
 * (주입 applicationId 자동 조회 | 폴백 입력) → GET /v3/payouts/preview → 지급 예정 금액과
 * 구인자 부담액(employerAmount)·기관 지원금(supportAmount)을 분리 표시.
 * 시니어 실지급액(net)·세전(gross)·세금(tax)도 함께 보여 준다.
 *
 * 금액은 서버 룰 테이블 기반 계산값(클라이언트 계산 없음, 코드 하드코딩 없음).
 * 근무 완료 전(400/409)에는 경고 카드 + '근무 확인하러 가기'(onBack 으로 목록 복귀).
 *
 * page.tsx 드릴다운에서 applicationId/onBack 을 주입하면 입력 없이 자동 조회한다.
 */

function formatWon(n: number): string {
  return `${Math.round(n).toLocaleString('ko-KR')}원`;
}

export interface PayoutSummaryProps {
  /** page.tsx 드릴다운에서 주입하는 신청 ID. */
  applicationId?: string;
  /** 목록으로 돌아가기. */
  onBack?: () => void;
}

export default function PayoutSummary({ applicationId: injectedAppId, onBack }: PayoutSummaryProps = {}) {
  const [appIdInput, setAppIdInput] = useState('');
  const [data, setData] = useState<PayoutPreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // 근무 완료 전(400/409) 여부 — 경고 카드 분기.
  const [notCompleted, setNotCompleted] = useState(false);

  async function load(id: string) {
    if (!id) return;
    setLoading(true);
    setError('');
    setNotCompleted(false);
    try {
      const res = await getPayoutPreview(id);
      setData(res);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 400 || err.status === 409)) {
        setNotCompleted(true);
        setError('');
      } else {
        setError(err instanceof ApiError ? previewError(err) : '지급 정보를 불러오지 못했습니다.');
      }
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  // 주입된 applicationId 자동 조회(드릴다운 진입).
  useEffect(() => {
    if (!injectedAppId) return;
    void load(injectedAppId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [injectedAppId]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const id = appIdInput.trim();
    if (!id) return;
    void load(id);
  }

  // 구인자 부담 비율(지원금 대비) — 표시용 보조 계산(금액 자체는 서버값 사용).
  const employerPct =
    data && data.gross > 0 ? Math.round((data.employerAmount / data.gross) * 100) : 0;
  const supportPct = data ? Math.max(0, 100 - employerPct) : 0;

  return (
    <section aria-labelledby="payout-heading">
      <h2 id="payout-heading" className="section-title">
        지급 예정 · 내 부담
      </h2>

      {/* 폴백: applicationId 미주입 시 입력 폼 */}
      {!injectedAppId && (
        <>
          <p className="field-hint">
            확정·근무 완료된 신청의 ID를 입력하면 지급 예정 금액과 구인자 부담액을 볼 수 있어요.
          </p>
          <form onSubmit={handleSubmit}>
            <div className="field">
              <label className="field-label" htmlFor="payout-app-id">
                신청 ID (Application ID)
              </label>
              <input
                id="payout-app-id"
                className="text-input"
                value={appIdInput}
                placeholder="예: 4821... (확정/근무 완료된 신청 ID)"
                onChange={(e) => setAppIdInput(e.target.value)}
                inputMode="text"
                autoComplete="off"
              />
            </div>
            <button type="submit" className="btn" disabled={!appIdInput.trim() || loading} aria-busy={loading}>
              {loading ? '불러오는 중…' : '지급 요약 보기'}
            </button>
          </form>
        </>
      )}

      {injectedAppId && loading && !data && (
        <p role="status" aria-live="polite" className="field-hint">
          지급 정보를 불러오는 중입니다…
        </p>
      )}

      {error && (
        <p role="alert" className="status-err" style={{ marginTop: '0.75rem' }}>
          {error}
        </p>
      )}

      {/* 근무 완료 전 안내 */}
      {notCompleted && (
        <div style={{ marginTop: injectedAppId ? 0 : '1.25rem' }}>
          <div className="warn-card" role="status" aria-live="polite">
            <span className="warn-card-emoji" aria-hidden="true">
              ⚠️
            </span>
            <span>아직 근무 완료가 확인되지 않았어요. 근무 확인 후 다시 시도해 주세요.</span>
          </div>
          {onBack && (
            <button type="button" className="btn" onClick={onBack}>
              <span aria-hidden="true">✅</span> 근무 확인하러 가기
            </button>
          )}
        </div>
      )}

      {data && (
        <div style={{ marginTop: injectedAppId ? 0 : '1.25rem' }}>
          {/* 구인자 부담액 강조 카드 */}
          <section className="card payout-employer-card">
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.05rem', fontWeight: 700, color: 'var(--muted)' }}>
              내 부담액 (구인자)
            </h3>
            <p className="payout-big">{formatWon(data.employerAmount)}</p>
            <p className="field-hint" style={{ margin: 0 }}>
              세전 일당 {formatWon(data.gross)} 중 기관 지원금을 뺀 금액입니다.
            </p>
          </section>

          {/* 부담/지원 분리 막대 */}
          <section className="card">
            <h3 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem', fontWeight: 800 }}>부담 구성</h3>
            <div
              className="split-bar"
              role="img"
              aria-label={`구인자 부담 ${employerPct}%, 기관 지원 ${supportPct}%`}
              style={{ marginBottom: '0.875rem' }}
            >
              <div className="split-employer" style={{ width: `${employerPct}%` }} />
              <div className="split-support" style={{ width: `${supportPct}%` }} />
            </div>
            <ul className="payout-breakdown">
              <li>
                <span className="pb-label">
                  <span className="pb-swatch swatch-employer" aria-hidden="true" />
                  구인자 부담
                </span>
                <span className="pb-value">{formatWon(data.employerAmount)}</span>
              </li>
              <li>
                <span className="pb-label">
                  <span className="pb-swatch swatch-support" aria-hidden="true" />
                  기관 지원금
                </span>
                <span className="pb-value">{formatWon(data.supportAmount)}</span>
              </li>
            </ul>
          </section>

          {/* 시니어 실지급/세금 등 상세 */}
          <section className="card">
            <h3 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem', fontWeight: 800 }}>지급 상세</h3>
            <ul className="payout-breakdown">
              <li>
                <span className="pb-label">세전 일당</span>
                <span className="pb-value">{formatWon(data.gross)}</span>
              </li>
              <li>
                <span className="pb-label">원천세</span>
                <span className="pb-value">{formatWon(data.tax)}</span>
              </li>
              <li className="pb-net">
                <span className="pb-label">시니어 실지급액</span>
                <span className="pb-value">{formatWon(data.net)}</span>
              </li>
            </ul>
            <p className="field-hint" style={{ marginTop: '0.75rem' }}>
              {data.notice}
            </p>
            <p className="field-hint" style={{ margin: '0.25rem 0 0', fontSize: '0.8rem' }}>
              {data.year}년 기준 · 적용 룰 버전{' '}
              {Object.entries(data.ruleVersions)
                .map(([k, v]) => `${k} v${v}`)
                .join(' · ')}
            </p>
          </section>

          {onBack && (
            <button type="button" className="btn neutral" onClick={onBack} style={{ marginTop: '0.5rem' }}>
              근무자 목록으로
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** preview 실패 상태코드를 구인자 메시지로(§M6.3.1). */
function previewError(err: ApiError): string {
  switch (err.status) {
    case 400:
    case 409:
      return '아직 근무 완료가 확인되지 않았습니다. 근무 확인 후 다시 시도해 주세요.';
    case 403:
      return '본인 공고의 신청만 조회할 수 있습니다.';
    case 404:
      return '해당 신청을 찾을 수 없습니다. 신청 ID를 확인해 주세요.';
    case 422:
      return '올해 지급 기준이 아직 준비되지 않았습니다.';
    default:
      return err.message;
  }
}
