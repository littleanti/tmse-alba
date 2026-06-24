/**
 * 시니어 PWA 스플래시 / 로딩 화면 (방향 A — 녹색 그라데이션 🌱).
 * 라우트 전환·초기 로드 시 표시. 접근성: aria-live status, 큰 안내 문구.
 */
export default function Loading() {
  return (
    <div className="splash" role="status" aria-live="polite">
      <div className="splash-logo" aria-hidden="true">
        🌱
      </div>
      <div>
        <p className="splash-title">틈새알바</p>
        <p className="splash-sub">
          쉽고 가까운 일자리를
          <br />
          말로 찾아드려요
        </p>
      </div>
    </div>
  );
}
