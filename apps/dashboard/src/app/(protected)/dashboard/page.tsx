import HealthWidget from '@/components/HealthWidget';

export default function DashboardPage() {
  return (
    <div style={{ display: 'grid', gap: 24, maxWidth: 720 }}>
      <div>
        <h1 style={{ margin: '0 0 4px' }}>기관 관제 대시보드</h1>
        <p style={{ color: 'var(--muted)', margin: 0 }}>
          M0 골격 — 집계/리포트 위젯은 M8 에서 채운다.
        </p>
      </div>
      <HealthWidget />
    </div>
  );
}
