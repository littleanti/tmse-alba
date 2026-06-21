/**
 * 접근성 환경설정(글꼴 배율·고대비) 로컬 적용 유틸.
 *
 * 프로필 저장 값(fontScale·highContrast)을 즉시 문서 루트에 반영해
 * "200% 글꼴/고대비" 요구를 클라이언트에서 미리보기/지속 적용한다.
 * (서버 저장은 PUT /v3/me/senior-profile, 로컬 적용은 이 유틸)
 */

const FONT_SCALE_KEY = 'tmse_senior_font_scale';
const CONTRAST_KEY = 'tmse_senior_high_contrast';

export const MIN_FONT_SCALE = 1.0;
export const MAX_FONT_SCALE = 2.0;
/** 1rem 기준 픽셀(globals.css :root font-size 와 동일). */
const BASE_FONT_PX = 20;

function clampScale(scale: number): number {
  if (Number.isNaN(scale)) return MIN_FONT_SCALE;
  return Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, scale));
}

/** 글꼴 배율을 문서 루트 font-size 에 반영(rem 기반 전체 확대). */
export function applyFontScale(scale: number): void {
  if (typeof document === 'undefined') return;
  const s = clampScale(scale);
  document.documentElement.style.fontSize = `${BASE_FONT_PX * s}px`;
  window.localStorage.setItem(FONT_SCALE_KEY, String(s));
}

/** 고대비 모드 토글(data-contrast 속성 → globals.css 에서 색 오버라이드). */
export function applyHighContrast(on: boolean): void {
  if (typeof document === 'undefined') return;
  if (on) document.documentElement.setAttribute('data-contrast', 'high');
  else document.documentElement.removeAttribute('data-contrast');
  window.localStorage.setItem(CONTRAST_KEY, on ? '1' : '0');
}

export function getStoredFontScale(): number {
  if (typeof window === 'undefined') return MIN_FONT_SCALE;
  const raw = window.localStorage.getItem(FONT_SCALE_KEY);
  return raw ? clampScale(Number(raw)) : MIN_FONT_SCALE;
}

export function getStoredHighContrast(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(CONTRAST_KEY) === '1';
}

/** 저장된 접근성 설정을 문서에 다시 적용(앱 부팅 시). */
export function restoreA11y(): void {
  applyFontScale(getStoredFontScale());
  applyHighContrast(getStoredHighContrast());
}

/* ───────────────────────────── TTS (speechSynthesis) ─────────────────── */

/** 음성 안내 — TTS on 일 때만. 미지원 브라우저는 무시. 시니어 배려로 느린 발화. */
export function speak(text: string, enabled: boolean): void {
  if (!enabled) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ko-KR';
    u.rate = 0.9; // 느린 발화(시니어 가독성)
    window.speechSynthesis.speak(u);
  } catch {
    /* TTS 실패는 조용히 무시(핵심 기능 아님) */
  }
}

/** 진행 중인 TTS 를 멈춘다(새 녹음 시작 등). */
export function stopSpeaking(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* noop */
  }
}

/* ───────────────────────────── 햅틱 (navigator.vibrate) ──────────────── */

/** 미리 정의한 햅틱 패턴(녹음 시작/선택 확정/오류 구분, 03_IMPL §M3.9). */
export const HAPTIC = {
  /** 녹음 시작 — 길게 한 번(LONG_PRESS 상당). */
  recordStart: 60,
  /** 선택/확정 — 짧게 한 번. */
  select: 25,
  /** 성공 확정 — 짧게 두 번. */
  success: [20, 40, 20] as number[],
  /** 오류 — 길게 두 번. */
  error: [80, 50, 80] as number[],
} as const;

/** 햅틱 피드백 — 미지원 브라우저(navigator.vibrate 없음)는 조용히 무시. */
export function vibrate(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    navigator.vibrate(pattern);
  } catch {
    /* 햅틱 실패는 무시(핵심 기능 아님) */
  }
}
