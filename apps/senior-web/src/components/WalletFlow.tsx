'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getWallet,
  getWelfareState,
  ApiError,
  type WalletResponse,
  type WalletPayoutItem,
  type WelfareStateResponse,
  type WelfareLevel,
  type PayoutStatus,
} from '@/lib/api';
import { speak, vibrate, HAPTIC } from '@/lib/a11y';

/**
 * 시니어 지갑 화면 (M6, 03_IMPL §M6.8 시니어 앱).
 *
 * - "받을 돈 / 받은 돈" 큰 카드(일자·실지급액·상태 배지). TTS 읽기.
 * - 올해 누적 소득(받은 돈)을 큰 숫자로.
 * - 복지 위험: level별 색상 + 쉬운 설명(easyMessage) + "자격 판정 아님" 고지 + ruleVersion.
 *
 * 접근성: 큰 글씨/버튼, 색+아이콘+텍스트 동시 표기, TTS 자동 안내, 햅틱.
 * 금액은 서버 룰 테이블 기반 계산값을 그대로 표시(클라이언트 계산 없음).
 */

/** 지급 상태별 표기(색+아이콘+텍스트 삼중). */
const STATUS_VIEW: Record<
  PayoutStatus,
  { label: string; icon: string; cls: string }
> = {
  paid: { label: '받았어요', icon: '✅', cls: 'status-ok' },
  requested: { label: '지급 예정', icon: '⏳', cls: '' },
  pending: { label: '준비 중', icon: '⏳', cls: '' },
  retrying: { label: '다시 보내는 중', icon: '🔁', cls: '' },
  failed: { label: '잠시 지연', icon: '⚠️', cls: 'status-err' },
  held: { label: '확인 필요', icon: '⚠️', cls: 'status-err' },
};

/** 복지 위험 등급별 표기(색+아이콘+한국어 라벨). near_limit=빨강. */
const WELFARE_VIEW: Record<
  WelfareLevel,
  { label: string; icon: string; cls: string }
> = {
  safe: { label: '안전', icon: '🟢', cls: 'welfare-safe' },
  caution: { label: '주의', icon: '🟡', cls: 'welfare-caution' },
  warn: { label: '경고', icon: '🟠', cls: 'welfare-warn' },
  near_limit: { label: '한도 임박', icon: '🔴', cls: 'welfare-near' },
};

function formatWon(n: number): string {
  return `${Math.round(n).toLocaleString('ko-KR')}원`;
}

/** "6월 16일" 형태. workDate 는 YYYY-MM-DD. */
function formatDate(ymd: string | null): string {
  if (!ymd) return '날짜 미정';
  const [, m, d] = ymd.split('-');
  if (!m || !d) return ymd;
  return `${Number(m)}월 ${Number(d)}일`;
}

function ttsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem('tmse_senior_tts') !== '0';
}

export default function WalletFlow() {
  const [wallet, setWallet] = useState<WalletResponse | null>(null);
  const [welfare, setWelfare] = useState<WelfareStateResponse | null>(null);
  const [welfareMsg, setWelfareMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const tts = useRef(false);
  const spokenRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setWelfareMsg('');
    try {
      // 지갑·복지는 독립 조회. 복지 룰 부재(422) 등은 화면 전체를 막지 않는다.
      const [walletRes, welfareRes] = await Promise.allSettled([
        getWallet(),
        getWelfareState(),
      ]);

      if (walletRes.status === 'fulfilled') {
        setWallet(walletRes.value);
      } else {
        throw walletRes.reason;
      }

      if (welfareRes.status === 'fulfilled') {
        setWelfare(welfareRes.value);
      } else {
        setWelfare(null);
        setWelfareMsg(
          welfareRes.reason instanceof ApiError &&
            welfareRes.reason.status === 422
            ? '올해 복지 안내 기준이 아직 준비되지 않았습니다.'
            : '복지 안내를 불러오지 못했습니다.',
        );
      }
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 403
          ? '본인 지갑만 볼 수 있습니다.'
          : '지갑 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
      );
      setWallet(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    tts.current = ttsEnabled();
    void load();
  }, [load]);

  // 처음 불러온 뒤 누적 소득을 한 번 TTS 안내.
  useEffect(() => {
    if (!wallet || spokenRef.current) return;
    spokenRef.current = true;
    speak(
      `올해 받은 돈은 ${formatWon(wallet.cumulativeIncome.netSum)}입니다.`,
      tts.current,
    );
  }, [wallet]);

  if (loading && !wallet) {
    return (
      <p role="status" aria-live="polite" style={{ fontSize: '1.3rem' }}>
        지갑 정보를 불러오는 중입니다…
      </p>
    );
  }

  if (error) {
    return (
      <div>
        <p role="alert" className="voice-error">
          {error}
        </p>
        <button type="button" className="touch-btn" onClick={() => void load()}>
          다시 불러오기
        </button>
      </div>
    );
  }

  const payouts = wallet?.payouts ?? [];
  // 받을 돈(아직 미지급) vs 받은 돈(paid) 분리.
  const upcoming = payouts.filter((p) => p.status !== 'paid');
  const completed = payouts.filter((p) => p.status === 'paid');

  return (
    <section aria-labelledby="wallet-heading">
      <h2 id="wallet-heading" style={{ fontSize: '1.6rem' }}>
        내 지갑
      </h2>

      {/* ── 올해 누적 소득(받은 돈) 큰 숫자 ── */}
      {wallet && (
        <section className="income-card" aria-labelledby="income-heading">
          <h3 id="income-heading" className="income-label">
            올해({wallet.cumulativeIncome.year}년) 받은 돈
          </h3>
          <p className="income-amount status-ok">
            {formatWon(wallet.cumulativeIncome.netSum)}
          </p>
          <p className="field-hint" style={{ margin: 0 }}>
            세전 합계 {formatWon(wallet.cumulativeIncome.grossSum)}
          </p>
        </section>
      )}

      {/* ── 받을 돈(지급 예정) ── */}
      <section aria-labelledby="upcoming-heading" style={{ marginTop: '1.5rem' }}>
        <h3 id="upcoming-heading" className="wallet-section-title">
          💰 받을 돈
        </h3>
        {upcoming.length === 0 ? (
          <p className="field-hint">아직 받을 예정인 돈이 없습니다.</p>
        ) : (
          <ul className="payout-list">
            {upcoming.map((p) => (
              <PayoutCard key={p.payoutId} p={p} tts={tts.current} />
            ))}
          </ul>
        )}
      </section>

      {/* ── 받은 돈(지급 완료) ── */}
      <section aria-labelledby="completed-heading" style={{ marginTop: '1.5rem' }}>
        <h3 id="completed-heading" className="wallet-section-title">
          ✅ 받은 돈
        </h3>
        {completed.length === 0 ? (
          <p className="field-hint">아직 받은 돈이 없습니다.</p>
        ) : (
          <ul className="payout-list">
            {completed.map((p) => (
              <PayoutCard key={p.payoutId} p={p} tts={tts.current} />
            ))}
          </ul>
        )}
      </section>

      {/* ── 복지 위험 안내(자격 판정 아님) ── */}
      <section aria-labelledby="welfare-heading" style={{ marginTop: '1.75rem' }}>
        <h3 id="welfare-heading" className="wallet-section-title">
          🛟 복지 안내
        </h3>
        {welfare ? (
          <WelfarePanel welfare={welfare} tts={tts.current} />
        ) : (
          <p className="field-hint">{welfareMsg || '복지 안내가 없습니다.'}</p>
        )}
      </section>

      <button
        type="button"
        className="touch-btn secondary"
        onClick={() => void load()}
        style={{ marginTop: '1.75rem', minHeight: '3.5rem', fontSize: '1.2rem' }}
        aria-busy={loading}
      >
        새로고침
      </button>
    </section>
  );
}

function PayoutCard({ p, tts }: { p: WalletPayoutItem; tts: boolean }) {
  const v = STATUS_VIEW[p.status] ?? STATUS_VIEW.pending;
  const dateText = formatDate(p.workDate);

  function readAloud() {
    speak(`${dateText}, ${formatWon(p.net)}, ${v.label}.`, tts);
    vibrate(HAPTIC.select);
  }

  return (
    <li className="payout-card">
      <div className="payout-card-head">
        <span className="payout-date">{dateText}</span>
        <span className={`payout-badge ${v.cls}`}>
          <span aria-hidden="true">{v.icon} </span>
          {v.label}
        </span>
      </div>
      <p className="payout-amount">
        <span className="field-hint" style={{ display: 'block', margin: 0 }}>
          실지급액
        </span>
        {formatWon(p.net)}
      </p>
      <button
        type="button"
        className="touch-btn secondary"
        onClick={readAloud}
        style={{ minHeight: '3rem', fontSize: '1.1rem' }}
      >
        <span aria-hidden="true">🔊 </span>소리로 듣기
      </button>
    </li>
  );
}

function WelfarePanel({
  welfare,
  tts,
}: {
  welfare: WelfareStateResponse;
  tts: boolean;
}) {
  const v = WELFARE_VIEW[welfare.level] ?? WELFARE_VIEW.safe;
  const spoken = useRef(false);

  // near_limit/warn 은 화면 진입 시 한 번 음성 안내(주의 환기).
  useEffect(() => {
    if (spoken.current) return;
    if (welfare.level === 'warn' || welfare.level === 'near_limit') {
      spoken.current = true;
      speak(welfare.easyMessage, tts);
      vibrate(HAPTIC.error);
    }
  }, [welfare, tts]);

  const pct =
    welfare.threshold > 0
      ? Math.min(
          100,
          Math.round((welfare.cumulativeIncome / welfare.threshold) * 100),
        )
      : 0;

  return (
    <div className={`welfare-panel ${v.cls}`}>
      <p className="welfare-level" role="status" aria-live="polite">
        <span aria-hidden="true">{v.icon} </span>
        {v.label}
      </p>
      <p className="welfare-message">{welfare.easyMessage}</p>

      <div
        className="welfare-bar"
        role="progressbar"
        aria-valuenow={welfare.cumulativeIncome}
        aria-valuemin={0}
        aria-valuemax={welfare.threshold}
        aria-label={`올해 소득 ${formatWon(welfare.cumulativeIncome)}, 안내 기준 ${formatWon(
          welfare.threshold,
        )}`}
      >
        <div className={`welfare-fill ${v.cls}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="field-hint" style={{ marginTop: '0.5rem' }}>
        올해 소득 {formatWon(welfare.cumulativeIncome)} / 안내 기준{' '}
        {formatWon(welfare.threshold)}
      </p>

      {/* "자격 판정 아님" 고지 + 적용 ruleVersion(작게) */}
      <p className="welfare-disclaimer">{welfare.disclaimer}</p>
      <p className="welfare-ruleinfo">
        적용 기준 버전 {welfare.ruleVersion} · {welfare.year}년
      </p>
    </div>
  );
}
