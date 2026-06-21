import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';

/**
 * 보호 레이아웃 골격 (03_IMPL §10.2).
 * M0: 더미 세션 쿠키 부재 시 /login 으로 리다이렉트(서버 컴포넌트 가드 골격).
 * M1 에서 실제 JWT 세션 검증으로 교체한다.
 */
export default function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hasSession = cookies().get('tmse_dummy_session')?.value === '1';
  if (!hasSession) {
    redirect('/login');
  }

  return (
    <div style={{ minHeight: '100vh' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '1rem 1.5rem',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <strong>틈새알바 관제</strong>
        <nav style={{ display: 'flex', gap: 16 }}>
          <Link href="/dashboard">대시보드</Link>
        </nav>
      </header>
      <main style={{ padding: '1.5rem' }}>{children}</main>
    </div>
  );
}
