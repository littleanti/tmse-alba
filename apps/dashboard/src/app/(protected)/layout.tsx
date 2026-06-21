'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { isAuthenticated, clearTokens } from '@/lib/api';

/**
 * agency_admin 보호 레이아웃 (M1 JWT 연동).
 * 토큰은 localStorage 에 저장되므로 클라이언트 가드로 검사한다(미인증 → /login).
 * 사이드바 내비게이션으로 6개 화면을 연결한다(03_IMPL §M8.8).
 */
const NAV: Array<{ href: string; label: string }> = [
  { href: '/dashboard', label: '개요 (Overview)' },
  { href: '/dashboard/programs', label: '사업 (Program)' },
  { href: '/dashboard/map', label: '지도 (Map)' },
  { href: '/dashboard/risk', label: '위험 (Risk)' },
  { href: '/dashboard/automation', label: '자동화 (Automation)' },
  { href: '/dashboard/reports', label: '보고서 (Reports)' },
];

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isAuthenticated()) {
      router.replace('/login');
      return;
    }
    setReady(true);
  }, [router]);

  function logout() {
    clearTokens();
    router.replace('/login');
  }

  if (!ready) {
    return (
      <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <p className="muted">인증 확인 중…</p>
      </main>
    );
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-brand">틈새알바 관제</div>
        <nav className="sidebar-nav" aria-label="대시보드 메뉴">
          {NAV.map((item) => {
            const active =
              item.href === '/dashboard'
                ? pathname === '/dashboard'
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`sidebar-link${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div>
        <header className="topbar">
          <strong>기관 관제 대시보드</strong>
          <button type="button" className="btn secondary" onClick={logout}>
            로그아웃
          </button>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
