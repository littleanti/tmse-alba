/**
 * 재확인 선택지 iconRef → 로컬 픽토그램(이모지) 매핑 (03_IMPL §M3.8).
 * 계약: 클라이언트가 iconRef 를 로컬 리소스로 매핑하며, 미지정 시 텍스트(큰 글씨)만 노출한다.
 * 이모지는 외부 의존성 없이 어떤 환경에서도 큰 픽토그램을 보장한다.
 */
const ICON_MAP: Record<string, string> = {
  ic_harvest: '🧺',
  ic_sorting: '🍎',
  ic_packing: '📦',
  ic_cleaning: '🧹',
  ic_dishwashing: '🍽️',
  ic_today: '☀️',
  ic_tomorrow: '🌅',
  ic_near: '📍',
  ic_pickup: '🚐',
};

/** iconRef 에 대응하는 픽토그램. 미지정이면 null(텍스트만 노출). */
export function iconFor(iconRef: string | undefined): string | null {
  if (!iconRef) return null;
  return ICON_MAP[iconRef] ?? null;
}
