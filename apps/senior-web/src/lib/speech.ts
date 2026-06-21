/**
 * 온디바이스 STT 래퍼 (00_BUILD_CONTEXT §2, 03_IMPL §M3.11).
 *
 * Web Speech API(webkitSpeechRecognition)로 브라우저 안에서 음성을 텍스트로 바꾼다.
 * 백엔드에는 변환된 텍스트만 전송한다(오디오 원본은 전송/저장하지 않음, §M3.10).
 * 미지원 브라우저는 isSttSupported()=false 로 알려 폴백(텍스트 입력) UI 로 전환한다.
 *
 * 표준 lib.dom 에는 SpeechRecognition 타입이 없으므로 최소 형태만 직접 선언한다.
 */

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}
interface SpeechRecognitionResultLike {
  readonly length: number;
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}
interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    webkitSpeechRecognition?: SpeechRecognitionCtor;
    SpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.webkitSpeechRecognition ?? w.SpeechRecognition ?? null;
}

/** 이 브라우저가 온디바이스 STT(Web Speech API)를 지원하는가. */
export function isSttSupported(): boolean {
  return getRecognitionCtor() !== null;
}

export interface SttCallbacks {
  /** 중간(미확정) 인식 텍스트 — 큰 글씨 라이브 표시용. */
  onInterim?: (text: string) => void;
  /** 최종 인식 텍스트. */
  onFinal: (text: string) => void;
  /** 인식/권한 오류(한국어 메시지). */
  onError: (message: string) => void;
  /** 인식 세션 종료(처리중 → idle 전환용). */
  onEnd?: () => void;
}

/** 음성 인식 세션 핸들 — stop() 으로 사용자가 종료할 수 있다. */
export interface SttSession {
  stop(): void;
  abort(): void;
}

function describeSttError(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return '마이크 사용이 허용되지 않았습니다. 마이크 권한을 켜 주세요.';
    case 'no-speech':
      return '소리가 들리지 않았습니다. 버튼을 누르고 다시 말씀해 주세요.';
    case 'audio-capture':
      return '마이크를 찾을 수 없습니다. 마이크를 확인해 주세요.';
    case 'network':
      return '네트워크 문제로 음성 인식에 실패했습니다.';
    case 'aborted':
      return '음성 인식이 중단되었습니다.';
    default:
      return '음성 인식에 실패했습니다. 다시 시도해 주세요.';
  }
}

/**
 * 온디바이스 STT 1회 인식을 시작한다.
 * 결과 텍스트는 onFinal 로 전달되며, 호출부가 이를 POST /v3/voice/intents 로 보낸다.
 * 미지원 브라우저면 null 을 반환한다(호출부는 폴백 텍스트 입력으로 전환).
 */
export function startStt(callbacks: SttCallbacks): SttSession | null {
  const Ctor = getRecognitionCtor();
  if (!Ctor) return null;

  const recognition = new Ctor();
  recognition.lang = 'ko-KR';
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalText = '';

  recognition.onresult = (ev: SpeechRecognitionEventLike) => {
    let interim = '';
    for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
      const result = ev.results[i];
      const alt = result[0];
      if (!alt) continue;
      if (result.isFinal) finalText += alt.transcript;
      else interim += alt.transcript;
    }
    if (interim && callbacks.onInterim) callbacks.onInterim(interim);
  };

  recognition.onerror = (ev: SpeechRecognitionErrorEventLike) => {
    callbacks.onError(describeSttError(ev.error));
  };

  recognition.onend = () => {
    const text = finalText.trim();
    if (text) callbacks.onFinal(text);
    if (callbacks.onEnd) callbacks.onEnd();
  };

  try {
    recognition.start();
  } catch {
    callbacks.onError('음성 인식을 시작할 수 없습니다. 다시 시도해 주세요.');
    return null;
  }

  return {
    stop: () => {
      try {
        recognition.stop();
      } catch {
        /* noop */
      }
    },
    abort: () => {
      try {
        recognition.abort();
      } catch {
        /* noop */
      }
    },
  };
}
