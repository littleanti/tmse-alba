/**
 * 시니어 개인정보 마스킹 (03_IMPL §M4.4.4) — 순수 함수.
 * 구인자 응답에서 이름·연락처는 비노출하고 마스킹 이름·trust_band 로 추상화한다.
 */

/** 한글 이름 마스킹: 첫 글자 + 'O' + 마지막 글자(예: 김O자). 2자=가운데 O, 1자=O. */
export function maskKoreanName(name: string | null | undefined): string {
  if (!name) return 'OOO';
  const chars = [...name.trim()];
  if (chars.length <= 1) return 'O';
  if (chars.length === 2) return `${chars[0]}O`;
  return `${chars[0]}${'O'.repeat(chars.length - 2)}${chars[chars.length - 1]}`;
}

/** Trust 점수(0..1) → 밴드. TrustSnapshot.band 와 일치시키되 점수만 있을 때 폴백. */
export function trustBand(score: number): 'low' | 'mid' | 'high' {
  if (score >= 0.75) return 'high';
  if (score >= 0.4) return 'mid';
  return 'low';
}
