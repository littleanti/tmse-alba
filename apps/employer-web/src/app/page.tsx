export default function HomePage() {
  return (
    <main
      style={{
        maxWidth: '44rem',
        margin: '0 auto',
        padding: '2rem 1.25rem',
      }}
    >
      <header style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.8rem', margin: '0 0 0.5rem' }}>
          틈새알바 구인자
        </h1>
        <p style={{ color: 'var(--muted)', margin: 0 }}>
          M0 골격 — 공고 등록/지원자 관리는 후속 마일스톤에서 채웁니다.
        </p>
      </header>

      <section className="card" aria-labelledby="next-heading">
        <h2 id="next-heading" style={{ marginTop: 0, fontSize: '1.3rem' }}>
          예정된 기능
        </h2>
        <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
          <li>공고 등록 (M2)</li>
          <li>지원자 매칭 확인 (M4)</li>
          <li>출근 확인 · 지급 (M5 · M6)</li>
        </ul>
      </section>
    </main>
  );
}
