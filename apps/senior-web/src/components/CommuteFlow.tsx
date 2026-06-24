'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  getMobilityPlan,
  postBoardingEvent,
  postAttendanceEvent,
  getCompletionProof,
  ApiError,
  type MobilityPlanResponse,
  type CompletionProofResponse,
  type BoardingEventResponse,
} from '@/lib/api';
import { getCurrentCoords, GeoError } from '@/lib/geo';
import { speak, vibrate, HAPTIC } from '@/lib/a11y';
import BoardingQr from './BoardingQr';

/**
 * 시니어 통근·출근 화면 (03_IMPL §M5.7.1, M5 데모 산출물).
 *
 * 흐름: 신청 ID 입력 → 픽업 카드(시간/장소/순번) → 탑승 QR(서버 JWS)
 *       → (도착 시) Geolocation 좌표로 출근 POST → 준비물/귀가 안내 → 검증 상태.
 * 접근성: 큰 글씨/버튼, TTS 자동 안내, 햅틱, 색+아이콘+텍스트 동시 표기.
 */

const PROOF_VIEW: Record<
  CompletionProofResponse['status'],
  { label: string; icon: string; cls: string }
> = {
  verified: { label: '근무 완료 확인됨', icon: '✅', cls: 'status-ok' },
  pending_auto_retry: { label: '확인 중 (잠시 후 다시 확인)', icon: '⏳', cls: '' },
  pending: { label: '출근 기록을 기다리는 중', icon: '⏳', cls: '' },
  rejected_or_no_show: { label: '확인되지 않음', icon: '⚠️', cls: 'status-err' },
};

const MOBILITY_LABEL: Record<MobilityPlanResponse['status'], string> = {
  planned: '탑승 대기',
  boarding: '탑승 완료',
  arrived: '작업지 도착',
  failed: '탑승 확인 실패',
};

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ko-KR', {
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function ttsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem('tmse_senior_tts') !== '0';
}

export default function CommuteFlow() {
  const searchParams = useSearchParams();
  const [appIdInput, setAppIdInput] = useState('');
  const [applicationId, setApplicationId] = useState('');
  const [plan, setPlan] = useState<MobilityPlanResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [boardingResult, setBoardingResult] = useState<BoardingEventResponse | null>(null);
  const [boardingBusy, setBoardingBusy] = useState(false);
  const [boardingMsg, setBoardingMsg] = useState('');

  const [arriveBusy, setArriveBusy] = useState(false);
  const [arriveMsg, setArriveMsg] = useState('');

  const [proof, setProof] = useState<CompletionProofResponse | null>(null);
  const [proofMsg, setProofMsg] = useState('');

  const tts = useRef(false);
  const autoLoadedRef = useRef(false);
  useEffect(() => {
    tts.current = ttsEnabled();
  }, []);

  const loadPlan = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    setError('');
    setProof(null);
    setBoardingResult(null);
    setBoardingMsg('');
    setArriveMsg('');
    try {
      const res = await getMobilityPlan(id);
      setPlan(res);
      if (res.status === 'boarding' || res.status === 'arrived') {
        setBoardingMsg('이미 탑승이 확인되었습니다.');
      }
      speak(
        `픽업 안내입니다. ${formatTime(res.pickup.time)}에 출발합니다. 차량에서 큐알 코드를 보여주세요.`,
        tts.current,
      );
    } catch (err) {
      setPlan(null);
      setError(planError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  // 내 일정(ScheduleList)에서 `?applicationId=` 로 진입하면 자동으로 픽업 안내를 불러온다.
  useEffect(() => {
    if (autoLoadedRef.current) return;
    const fromQuery = searchParams.get('applicationId');
    if (fromQuery) {
      autoLoadedRef.current = true;
      setAppIdInput(fromQuery);
      setApplicationId(fromQuery);
      void loadPlan(fromQuery);
    }
  }, [searchParams, loadPlan]);

  function handleLoad(e: React.FormEvent) {
    e.preventDefault();
    const id = appIdInput.trim();
    if (!id) return;
    setApplicationId(id);
    void loadPlan(id);
  }

  async function handleBoarding() {
    if (!plan) return;
    setBoardingBusy(true);
    setBoardingMsg('');
    try {
      // 탑승 확인은 QR 토큰 검증(시니어가 직접 "탑승했어요" 누름 = 자기 토큰 제출).
      const res = await postBoardingEvent({
        boardingToken: plan.boardingToken,
        method: 'qr',
      });
      setBoardingResult(res);
      setPlan({ ...plan, status: res.mobilityStatus });
      setBoardingMsg('탑승이 확인되었습니다.');
      vibrate(HAPTIC.success);
      speak('탑승이 확인되었습니다. 안전하게 이동하세요.', tts.current);
    } catch (err) {
      setBoardingMsg(boardingError(err));
      vibrate(HAPTIC.error);
    } finally {
      setBoardingBusy(false);
    }
  }

  async function handleArriveCheckIn() {
    if (!applicationId) return;
    setArriveBusy(true);
    setArriveMsg('');
    try {
      // 도착 시 Geolocation 좌표를 출근(check_in, method=gps) 이벤트의 geo 로 POST.
      const coords = await getCurrentCoords();
      const res = await postAttendanceEvent({
        applicationId,
        type: 'check_in',
        method: 'gps',
        geo: { lat: coords.lat, lng: coords.lng },
      });
      if (res.geofenceInside) {
        setArriveMsg('작업지 도착이 확인되어 출근 처리되었습니다.');
        vibrate(HAPTIC.success);
        speak('작업지에 도착하여 출근이 확인되었습니다.', tts.current);
      } else {
        setArriveMsg('아직 작업지 근처가 아닙니다. 도착 후 다시 눌러 주세요.');
        speak('아직 작업지에 도착하지 않았습니다.', tts.current);
      }
      if (plan && res.geofenceInside) setPlan({ ...plan, status: 'arrived' });
      void refreshProof();
    } catch (err) {
      setArriveMsg(err instanceof GeoError ? err.message : arriveError(err));
      vibrate(HAPTIC.error);
    } finally {
      setArriveBusy(false);
    }
  }

  const refreshProof = useCallback(async () => {
    if (!applicationId) return;
    setProofMsg('');
    try {
      const res = await getCompletionProof(applicationId);
      setProof(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setProof(null);
        setProofMsg('아직 검증 전입니다. 출근/근무 확인 후 표시됩니다.');
      } else {
        setProofMsg('상태를 불러오지 못했습니다.');
      }
    }
  }, [applicationId]);

  const boardingConfirmed =
    plan != null && (plan.status === 'boarding' || plan.status === 'arrived');
  // 작업지 근처 아님(geofence 밖) — 출근 메시지로 판별. 검증 거부/미출근 상태.
  const notNearSite = arriveMsg.includes('근처가 아닙니다');
  const notVerified = proof?.status === 'rejected_or_no_show';

  return (
    <section aria-labelledby="commute-heading">
      <h2 id="commute-heading" style={{ fontSize: '1.6rem' }}>
        통근·출근
      </h2>
      <p className="field-hint">
        확정된 신청의 ID를 입력하면 픽업 안내와 탑승 QR을 볼 수 있어요.
      </p>

      <form onSubmit={handleLoad}>
        <div className="field">
          <label className="field-label" htmlFor="commute-app-id">
            신청 번호 (Application ID)
          </label>
          <input
            id="commute-app-id"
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
          className="touch-btn"
          disabled={!appIdInput.trim() || loading}
          aria-busy={loading}
        >
          {loading ? '불러오는 중…' : '픽업 안내 보기'}
        </button>
      </form>

      {error && (
        <p role="alert" className="voice-error" style={{ marginTop: '1.25rem' }}>
          {error}
        </p>
      )}

      {plan && (
        <div style={{ marginTop: '1.5rem' }}>
          {/* ── 픽업 안내 카드 ── */}
          <section className="job-card" aria-labelledby="pickup-card-heading">
            <span className="job-card-rank" aria-hidden="true">
              {MOBILITY_LABEL[plan.status]}
            </span>
            <h3 id="pickup-card-heading" className="job-card-title">
              픽업 안내
            </h3>
            <ul className="job-info-list">
              <li className="job-info-row">
                <span className="job-info-icon" aria-hidden="true">🕒</span>
                <span className="job-info-label">시간</span>
                <span className="job-info-value">{formatTime(plan.pickup.time)}</span>
              </li>
              <li className="job-info-row">
                <span className="job-info-icon" aria-hidden="true">📍</span>
                <span className="job-info-label">장소</span>
                <span className="job-info-value">
                  위도 {plan.pickup.lat.toFixed(4)}, 경도 {plan.pickup.lng.toFixed(4)}
                </span>
              </li>
              {plan.vehicleRef && (
                <li className="job-info-row">
                  <span className="job-info-icon" aria-hidden="true">🚐</span>
                  <span className="job-info-label">차량</span>
                  <span className="job-info-value">{plan.vehicleRef}</span>
                </li>
              )}
              {plan.routeSeq != null && (
                <li className="job-info-row">
                  <span className="job-info-icon" aria-hidden="true">🔢</span>
                  <span className="job-info-label">순번</span>
                  <span className="job-info-value">{plan.routeSeq}번째 탑승</span>
                </li>
              )}
            </ul>
          </section>

          {/* ── 탑승 QR ── */}
          <section className="qr-card" aria-labelledby="qr-heading">
            <h3 id="qr-heading" className="qr-card-title">
              탑승 QR 코드
            </h3>
            <p className="field-hint" style={{ textAlign: 'center' }}>
              기사님께 이 화면을 보여주세요.
            </p>
            <BoardingQr token={plan.boardingToken} />
            <p className="qr-expiry">
              유효 시간: {formatTime(plan.boardingTokenExpiresAt)}까지
            </p>
            <button
              type="button"
              className="touch-btn apply-btn"
              onClick={handleBoarding}
              disabled={boardingBusy || plan.status === 'boarding' || plan.status === 'arrived'}
              aria-busy={boardingBusy}
              style={{ marginTop: '1rem' }}
            >
              <span className="apply-icon" aria-hidden="true">🚌</span>
              {plan.status === 'boarding' || plan.status === 'arrived'
                ? '탑승 확인됨'
                : boardingBusy
                  ? '확인 중…'
                  : '탑승했어요'}
            </button>
            {boardingMsg && !boardingConfirmed && (
              <p
                role="status"
                aria-live="polite"
                style={{ fontSize: '1.2rem', fontWeight: 700, marginTop: '0.75rem' }}
              >
                {boardingMsg}
              </p>
            )}
          </section>

          {/* 탑승 확인됨 상태(목업: ✅ 큰 안내) */}
          {boardingConfirmed && (
            <div className="commute-status ok" role="status" aria-live="polite">
              <span className="commute-status-icon" aria-hidden="true">
                ✅
              </span>
              <div>
                <p className="commute-status-title">탑승이 확인됐어요</p>
                <p className="commute-status-sub">
                  작업지에 도착하면 아래에서 출근을 눌러주세요
                </p>
              </div>
            </div>
          )}

          {/* ── 오늘 갈 일·준비물 체크리스트 ── */}
          <section className="panel" aria-labelledby="prep-heading">
            <h3 id="prep-heading" style={{ fontSize: '1.4rem', margin: '0 0 0.75rem' }}>
              오늘 준비물
            </h3>
            {plan.prepNotes.length === 0 ? (
              <p style={{ fontSize: '1.2rem' }}>준비물 안내가 없습니다.</p>
            ) : (
              <ul className="prep-list">
                {plan.prepNotes.map((item, i) => (
                  <li key={`${item}-${i}`} className="prep-item">
                    <input
                      type="checkbox"
                      id={`prep-${i}`}
                      className="prep-check"
                    />
                    <label htmlFor={`prep-${i}`} className="prep-label">
                      {item}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* ── 도착·출근 (Geolocation) ── */}
          <section className="panel" aria-labelledby="arrive-heading">
            <h3 id="arrive-heading" style={{ fontSize: '1.4rem', margin: '0 0 0.5rem' }}>
              작업지 도착
            </h3>
            <p className="field-hint">
              작업지에 도착하면 아래 버튼을 눌러 출근을 확인하세요. 현재 위치를 사용합니다.
            </p>
            <button
              type="button"
              className="touch-btn secondary"
              onClick={handleArriveCheckIn}
              disabled={arriveBusy}
              aria-busy={arriveBusy}
              style={{ minHeight: '5rem', fontSize: '1.5rem' }}
            >
              <span aria-hidden="true">📍 </span>
              {arriveBusy ? '위치 확인 중…' : '도착했어요 (출근)'}
            </button>
            {arriveMsg && !notNearSite && (
              <p
                role="status"
                aria-live="polite"
                style={{ fontSize: '1.2rem', fontWeight: 700, marginTop: '0.75rem' }}
              >
                {arriveMsg}
              </p>
            )}

            {/* 작업지 근처 아님(목업: 📍 경고 + 지도 스텁) — 지도는 Port 뒤 Mock */}
            {notNearSite && (
              <div role="status" aria-live="polite" style={{ marginTop: '1rem' }}>
                <div className="commute-status warn">
                  <span className="commute-status-icon" aria-hidden="true">
                    📍
                  </span>
                  <div>
                    <p className="commute-status-title">아직 작업지 근처가 아니에요</p>
                    <p className="commute-status-sub">
                      작업지에 도착한 뒤에 다시 눌러주세요
                    </p>
                  </div>
                </div>
                <div className="map-stub" aria-hidden="true">
                  🗺️
                </div>
              </div>
            )}
          </section>

          {/* ── 귀가 안내 ── */}
          <section className="panel" aria-labelledby="return-heading">
            <h3 id="return-heading" style={{ fontSize: '1.4rem', margin: '0 0 0.5rem' }}>
              귀가 안내
            </h3>
            <p style={{ fontSize: '1.3rem', margin: 0, wordBreak: 'keep-all' }}>
              {plan.returnGuide}
            </p>
          </section>

          {/* ── 출근/검증 상태 ── */}
          <section className="panel" aria-labelledby="proof-heading">
            <h3 id="proof-heading" style={{ fontSize: '1.4rem', margin: '0 0 0.5rem' }}>
              출근 상태
            </h3>
            {notVerified ? (
              <div className="commute-status err" role="alert">
                <span className="commute-status-icon" aria-hidden="true">
                  ⚠️
                </span>
                <div>
                  <p className="commute-status-title">아직 확인되지 않았어요</p>
                  <p className="commute-status-sub">
                    출근 기록을 기다리고 있어요. 잠시 후 자동으로 다시 확인해요.
                  </p>
                </div>
              </div>
            ) : proof ? (
              <ProofView proof={proof} />
            ) : (
              <p style={{ fontSize: '1.2rem' }}>{proofMsg || '아직 확인 전입니다.'}</p>
            )}
            <button
              type="button"
              className="touch-btn secondary"
              onClick={() => void refreshProof()}
              style={{ marginTop: '0.75rem', minHeight: '3.5rem', fontSize: '1.2rem' }}
            >
              상태 새로고침
            </button>
            {/* 검증 안 됨 — 상담 연결(목업 "📞 도와줘"). 전화 연결은 Mock(tel: 링크). */}
            {notVerified && (
              <a
                href="tel:1522-0000"
                className="touch-btn"
                style={{ marginTop: '0.75rem' }}
              >
                <span aria-hidden="true">📞 </span>도와줘 (상담 연결)
              </a>
            )}
          </section>
        </div>
      )}
    </section>
  );
}

function ProofView({ proof }: { proof: CompletionProofResponse }) {
  const v = PROOF_VIEW[proof.status] ?? PROOF_VIEW.pending;
  return (
    <div>
      <p
        className={v.cls}
        style={{ fontSize: '1.5rem', fontWeight: 800, margin: '0 0 0.5rem' }}
      >
        <span aria-hidden="true">{v.icon} </span>
        {v.label}
      </p>
      <p className="field-hint" style={{ margin: 0 }}>
        검증 점수 {(proof.verificationScore * 100).toFixed(0)}점 · QR{' '}
        {Math.round(proof.signals.qrNfc * 100)} / 위치{' '}
        {Math.round(proof.signals.geofence * 100)} / 시간{' '}
        {Math.round(proof.signals.timeWindow * 100)} / 확인{' '}
        {Math.round(proof.signals.employerConfirm * 100)}
      </p>
    </div>
  );
}

function planError(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.status) {
      case 403:
        return '본인 신청만 조회할 수 있습니다.';
      case 404:
        return '아직 픽업 안내가 준비되지 않았습니다. 확정 직후라면 잠시 후 다시 시도해 주세요.';
      default:
        return err.message;
    }
  }
  return '픽업 안내를 불러오지 못했습니다.';
}

function boardingError(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.status) {
      case 401:
        return '탑승 코드 확인에 실패했습니다. 화면을 새로고침해 주세요.';
      case 409:
        return '이미 탑승이 확인되었습니다.';
      case 410:
        return '탑승 코드가 만료되었습니다. 화면을 새로고침해 주세요.';
      case 422:
        return '지원하지 않는 탑승 방식입니다.';
      default:
        return err.message;
    }
  }
  return '탑승 확인에 실패했습니다.';
}

function arriveError(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.status) {
      case 403:
        return '본인 신청만 출근할 수 있습니다.';
      case 404:
        return '신청 정보를 찾을 수 없습니다.';
      default:
        return err.message;
    }
  }
  return '출근 확인에 실패했습니다.';
}
