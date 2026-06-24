'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  postVoiceIntent,
  type ConfirmationPayload,
  type ConfirmationQuestion,
  type ResolvedSlots,
  type VoiceIntentResponse,
  type AutoSearchRequest,
  ApiError,
} from '@/lib/api';
import { slotsToCriteria } from '@/lib/matchCriteria';
import { isSttSupported, startStt, type SttSession } from '@/lib/speech';
import {
  speak,
  stopSpeaking,
  vibrate,
  HAPTIC,
  getStoredHighContrast,
} from '@/lib/a11y';
import { iconFor } from '@/lib/voiceIcons';

/**
 * M3 시니어 음성 접수 화면 (03_IMPL §M3.9).
 * 중앙 대형 마이크 버튼(누름/듣는중/처리중 3상태) → 온디바이스 STT → POST /v3/voice/intents.
 * STT 결과를 큰 글씨로 확인, TTS 안내, 햅틱. needsConfirmation 시 큰 글씨+아이콘 선택지 카드로 재확인.
 * Web Speech 미지원 브라우저는 텍스트 입력 폴백으로 전환한다.
 */

type MicState = 'idle' | 'listening' | 'processing';

const WORK_TYPE_LABELS: Record<string, string> = {
  harvest: '수확 (따기)',
  sorting: '선별 (고르기)',
  cleaning: '청소',
  dishwashing: '설거지',
  packing: '포장 (담기)',
};
const DAY_LABELS: Record<string, string> = {
  today: '오늘',
  tomorrow: '내일',
  day_after_tomorrow: '모레',
};
const TIME_LABELS: Record<string, string> = {
  morning: '오전',
  afternoon: '오후',
  evening: '저녁',
};
const DISTANCE_LABELS: Record<string, string> = {
  near: '가까운 곳',
  walkable: '걸어갈 수 있는 곳',
  pickup_required: '차로 데리러 오는 곳',
};

/** 슬롯 경로 문자열('workType' | 'dateTime.relativeDay' | 'distance.preference')을 ResolvedSlots 로 변환. */
function buildResolved(slotPath: string, value: string): ResolvedSlots {
  if (slotPath === 'workType') return { workType: { code: value as never } };
  if (slotPath === 'dateTime.relativeDay') {
    return { dateTime: { relativeDay: value as never } };
  }
  if (slotPath === 'distance.preference') {
    return { distance: { preference: value as never } };
  }
  return {};
}

/** 확정된 슬롯을 시니어가 읽을 수 있는 한 줄 요약으로. */
function summarizeSlots(res: VoiceIntentResponse): string {
  const parts: string[] = [];
  const { dateTime, workType, distance } = res.slots;
  if (dateTime.relativeDay) parts.push(DAY_LABELS[dateTime.relativeDay] ?? '');
  if (dateTime.timeOfDay) parts.push(TIME_LABELS[dateTime.timeOfDay] ?? '');
  if (distance.preference) parts.push(DISTANCE_LABELS[distance.preference] ?? '');
  if (workType.code) parts.push(WORK_TYPE_LABELS[workType.code] ?? '');
  const body = parts.filter(Boolean).join(' · ');
  return body ? `${body} 일을 찾고 있어요.` : '원하시는 일을 접수했어요.';
}

/** 음성 흐름 → 매칭 화면 인계용 sessionStorage 키(/match 와 동일). */
const MATCH_REQUEST_KEY = 'tmse_match_request';

export default function VoiceCapture() {
  const router = useRouter();
  const [supported, setSupported] = useState(true);
  const [ttsOn, setTtsOn] = useState(true);
  const [micState, setMicState] = useState<MicState>('idle');
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<VoiceIntentResponse | null>(null);
  const [fallbackText, setFallbackText] = useState('');

  const sessionRef = useRef<SttSession | null>(null);

  useEffect(() => {
    setSupported(isSttSupported());
    // 고대비 사용자는 TTS 도 함께 쓰는 경우가 많아 기본 on. 사용자가 토글 가능.
    void getStoredHighContrast();
    return () => {
      sessionRef.current?.abort();
      stopSpeaking();
    };
  }, []);

  /** STT 텍스트(또는 폴백 입력)를 백엔드로 보내고 결과/재확인을 처리. */
  const submitText = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text) {
        setError('인식된 말이 없습니다. 다시 말씀해 주세요.');
        setMicState('idle');
        return;
      }
      setMicState('processing');
      setError('');
      try {
        const res = await postVoiceIntent({ rawText: text });
        setResult(res);
        if (res.needsConfirmation && res.confirmation) {
          vibrate(HAPTIC.select);
          speak(res.confirmation.ttsPrompt, ttsOn);
        } else {
          vibrate(HAPTIC.success);
          speak(summarizeSlots(res), ttsOn);
        }
      } catch (err) {
        vibrate(HAPTIC.error);
        const msg =
          err instanceof ApiError
            ? err.message
            : '접수 중 문제가 발생했습니다. 다시 시도해 주세요.';
        setError(msg);
        speak(msg, ttsOn);
      } finally {
        setMicState('idle');
      }
    },
    [ttsOn],
  );

  /** 마이크 버튼: idle → 녹음 시작, listening → 녹음 종료. */
  const handleMicPress = useCallback(() => {
    if (micState === 'processing') return;

    if (micState === 'listening') {
      sessionRef.current?.stop();
      return;
    }

    // 새 접수 시작: 이전 결과/오류 초기화
    stopSpeaking();
    setError('');
    setResult(null);
    setTranscript('');
    setInterim('');
    vibrate(HAPTIC.recordStart);

    const session = startStt({
      onInterim: (t) => setInterim(t),
      onFinal: (t) => {
        setTranscript(t);
        setInterim('');
        void submitText(t);
      },
      onError: (msg) => {
        setError(msg);
        setMicState('idle');
        setInterim('');
        vibrate(HAPTIC.error);
        speak(msg, ttsOn);
      },
      onEnd: () => {
        // onFinal 이 없으면(빈 인식) 여기서 idle 복귀
        setMicState((s) => (s === 'listening' ? 'idle' : s));
      },
    });

    if (!session) {
      setSupported(false);
      setMicState('idle');
      return;
    }
    sessionRef.current = session;
    setMicState('listening');
  }, [micState, submitText, ttsOn]);

  /** 재확인 선택지 카드 선택 → 같은 id 로 확정 재요청. */
  const handleChoose = useCallback(
    async (question: ConfirmationQuestion, value: string) => {
      if (!result) return;
      vibrate(HAPTIC.select);
      setMicState('processing');
      setError('');
      try {
        const res = await postVoiceIntent({
          rawText: transcript || '재확인',
          confirmIntentId: result.id,
          resolvedSlots: buildResolved(question.slot, value),
        });
        setResult(res);
        if (res.needsConfirmation && res.confirmation) {
          vibrate(HAPTIC.select);
          speak(res.confirmation.ttsPrompt, ttsOn);
        } else {
          vibrate(HAPTIC.success);
          speak(summarizeSlots(res), ttsOn);
        }
      } catch (err) {
        vibrate(HAPTIC.error);
        const msg =
          err instanceof ApiError
            ? err.message
            : '선택을 저장하지 못했습니다. 다시 시도해 주세요.';
        setError(msg);
        speak(msg, ttsOn);
      } finally {
        setMicState('idle');
      }
    },
    [result, transcript, ttsOn],
  );

  /** 확정된 음성 슬롯 → auto-search 조건으로 매칭 화면 인계(§M4.8.1 음성 연계). */
  const handleFindJobs = useCallback(() => {
    if (!result) return;
    vibrate(HAPTIC.select);
    const request: AutoSearchRequest = {
      voice_intent_id: result.id,
      criteria: slotsToCriteria(result.slots),
      limit: 3,
    };
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(MATCH_REQUEST_KEY, JSON.stringify(request));
    }
    router.push('/match?auto=1');
  }, [result, router]);

  const micLabel =
    micState === 'listening'
      ? '듣고 있어요. 다시 누르면 멈춥니다'
      : micState === 'processing'
        ? '말씀을 처리하고 있어요'
        : '말하기 버튼, 누르고 말하세요';

  const confirmation: ConfirmationPayload | undefined =
    result?.needsConfirmation ? result.confirmation : undefined;
  const confirmed = result && !result.needsConfirmation;

  return (
    <section aria-labelledby="voice-heading">
      <h2 id="voice-heading" style={{ fontSize: '1.6rem', textAlign: 'center' }}>
        말로 일자리 찾기
      </h2>

      {/* TTS 켜기/끄기 — 목업 "🔊 음성 안내 [켜짐]" 헤더 카드 */}
      <div className="voice-tts-row">
        <span className="voice-tts-label">
          <span aria-hidden="true">🔊 </span>음성 안내
        </span>
        <button
          type="button"
          className="switch-btn"
          role="switch"
          aria-checked={ttsOn}
          aria-label={ttsOn ? '음성 안내 끄기' : '음성 안내 켜기'}
          onClick={() => {
            const next = !ttsOn;
            setTtsOn(next);
            if (next) speak('음성 안내를 켰습니다.', true);
            else stopSpeaking();
          }}
        >
          {ttsOn ? '켜짐' : '꺼짐'}
        </button>
      </div>

      {supported ? (
        <>
          {/* 중앙 대형 마이크 버튼 (200dp 상당, 3상태) */}
          <div className="mic-wrap">
            <button
              type="button"
              className={`mic-btn mic-${micState}`}
              onClick={handleMicPress}
              disabled={micState === 'processing'}
              aria-label={micLabel}
              aria-pressed={micState === 'listening'}
              aria-busy={micState === 'processing'}
            >
              <span className="mic-icon" aria-hidden="true">
                {micState === 'processing' ? '⏳' : '🎙️'}
              </span>
              <span className="mic-text">
                {micState === 'listening'
                  ? '듣는 중…'
                  : micState === 'processing'
                    ? '처리 중…'
                    : '눌러서 말하기'}
              </span>
            </button>
          </div>

          {/* 상태 안내(스크린리더 live) */}
          <p role="status" aria-live="polite" className="mic-hint">
            {micState === 'idle' && !result && !error && '버튼을 누르고 원하는 일을 말씀해 주세요.'}
            {micState === 'listening' && '듣고 있어요. 말씀이 끝나면 잠시 기다려 주세요.'}
            {micState === 'processing' && '말씀을 처리하고 있어요.'}
          </p>

          {/* "이렇게 말해보세요" 예시 카드(목업 룩) — 첫 접수 전에만 */}
          {micState === 'idle' && !result && !transcript && (
            <div className="voice-hint-card">
              <p className="voice-hint-label">이렇게 말해보세요</p>
              <p className="voice-hint-quote">“내일 오전 가까운 사과 따기 일 찾아줘”</p>
            </div>
          )}
        </>
      ) : (
        // Web Speech 미지원 폴백: 텍스트 입력
        <div className="panel" role="group" aria-labelledby="fallback-heading">
          <p id="fallback-heading" className="field-hint" style={{ fontSize: '1.1rem' }}>
            이 기기는 음성 인식을 지원하지 않습니다. 아래에 원하는 일을 글로 적어 주세요.
          </p>
          <label className="field-label" htmlFor="fallback-input">
            찾는 일 (예: 내일 오전 가까운 사과 작업)
          </label>
          <textarea
            id="fallback-input"
            className="text-input"
            rows={2}
            value={fallbackText}
            onChange={(e) => setFallbackText(e.target.value)}
            style={{ resize: 'vertical' }}
          />
          <button
            type="button"
            className="touch-btn"
            style={{ marginTop: '1rem' }}
            disabled={micState === 'processing' || !fallbackText.trim()}
            onClick={() => {
              setTranscript(fallbackText);
              void submitText(fallbackText);
            }}
          >
            {micState === 'processing' ? '처리 중…' : '일자리 찾기'}
          </button>
        </div>
      )}

      {/* STT 결과 큰 글씨 확인 */}
      {transcript && (
        <div className="transcript-box" aria-live="polite">
          <p className="transcript-label">이렇게 들었어요</p>
          <p className="transcript-text">“{transcript}”</p>
          {!result && micState !== 'processing' && (
            <button
              type="button"
              className="touch-btn secondary"
              onClick={handleMicPress}
              style={{ marginTop: '0.75rem' }}
            >
              다시 말할게요
            </button>
          )}
        </div>
      )}

      {/* 듣는 중 라이브 인식 텍스트 */}
      {interim && (
        <p className="interim-text" aria-live="polite">
          {interim}
        </p>
      )}

      {/* 오류 안내 */}
      {error && (
        <p role="alert" className="voice-error">
          {error}
        </p>
      )}

      {/* 재확인: 큰 글씨 + 아이콘 선택지 카드(한 화면 2~3개) */}
      {confirmation && (
        <div className="confirm-wrap">
          <p className="confirm-prompt" aria-live="polite">
            {confirmation.ttsPrompt}
          </p>
          {confirmation.questions.map((q) => (
            <fieldset key={q.slot} className="confirm-question">
              <legend className="confirm-q-text">{q.questionText}</legend>
              <div className="choice-stack">
                {q.choices.map((c) => {
                  const icon = iconFor(c.iconRef);
                  return (
                    <button
                      key={c.value}
                      type="button"
                      className="choice-card"
                      onClick={() => void handleChoose(q, c.value)}
                      disabled={micState === 'processing'}
                      aria-label={c.label}
                    >
                      {icon && (
                        <span className="choice-icon" aria-hidden="true">
                          {icon}
                        </span>
                      )}
                      <span className="choice-label">{c.label}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      )}

      {/* 확정 결과 */}
      {confirmed && (
        <div className="confirmed-box" role="status" aria-live="polite">
          <p className="confirmed-icon" aria-hidden="true">
            ✅
          </p>
          <p className="confirmed-text">{summarizeSlots(result)}</p>

          {/* 일자리 찾기(매칭 화면 인계) — 일자리 검색 의도일 때만 */}
          {result.intentType === 'job_search' && (
            <button
              type="button"
              className="touch-btn apply-btn"
              style={{ marginTop: '1.25rem' }}
              onClick={handleFindJobs}
            >
              <span className="apply-icon" aria-hidden="true">
                🔎
              </span>
              이 조건으로 일자리 찾기
            </button>
          )}

          <button
            type="button"
            className="touch-btn secondary"
            style={{ marginTop: '1rem' }}
            onClick={handleMicPress}
          >
            다시 말하기
          </button>
        </div>
      )}
    </section>
  );
}
