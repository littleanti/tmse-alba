import HealthButton from '@/components/HealthButton';

export default function HomePage() {
  return (
    <main
      style={{
        maxWidth: '40rem',
        margin: '0 auto',
        padding: '2rem 1.25rem',
      }}
    >
      <header style={{ marginBottom: '2rem' }}>
        <h1 style={{ fontSize: '2rem', margin: '0 0 0.5rem' }}>
          틈새알바
        </h1>
        <p style={{ fontSize: '1.2rem', color: 'var(--muted)', margin: 0 }}>
          쉽고 가까운 일자리를 찾아드립니다.
        </p>
      </header>

      <section aria-labelledby="connect-heading">
        <h2 id="connect-heading" style={{ fontSize: '1.4rem' }}>
          서버 상태
        </h2>
        <HealthButton />
      </section>
    </main>
  );
}
