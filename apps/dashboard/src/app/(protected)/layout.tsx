'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { isAuthenticated, clearTokens, getRole } from '@/lib/api';

/**
 * agency_admin 보호 레이아웃 (M1 JWT 연동).
 * 토큰은 localStorage 에 저장되므로 클라이언트 가드로 검사한다(미인증 → /login).
 * 사이드바 내비게이션으로 6개 화면을 연결한다(IMPLEMENTATION §M8.8).
 * 셸 비주얼은 docs/대시보드 목업.dc.html(라이트·녹색 리디자인)을 따른다:
 * 녹색 그라데이션 사이드바(브랜드 로고 + 이모지 내비 + 하단 기관 카드) + 상단 바(갱신 pill·아바타).
 */
const NAV: Array<{ href: string; label: string; icon: string }> = [
  { href: '/dashboard', label: '개요 (Overview)', icon: '📊' },
  { href: '/dashboard/programs', label: '사업 (Program)', icon: '📋' },
  { href: '/dashboard/map', label: '지도 (Map)', icon: '🗺️' },
  { href: '/dashboard/risk', label: '위험 (Risk)', icon: '⚠️' },
  { href: '/dashboard/automation', label: '자동화 (Automation)', icon: '⚙️' },
  { href: '/dashboard/reports', label: '보고서 (Reports)', icon: '📄' },
];

/** 역할 코드 → 한국어 라벨. (담당자 실명/기관명은 백엔드 /me 미노출이라 역할로 대체.) */
const ROLE_LABELS: Record<string, string> = {
  agency_admin: '기관 담당자',
};

/** "HH:MM" 현재 시각 (클라이언트 전용 — 자동 갱신 cadence 표시). */
function useClock(): string | null {
  const [time, setTime] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => {
      const d = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      setTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
  return time;
}

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [role, setRole] = useState<string | null>(null);
  const clock = useClock();

  useEffect(() => {
    if (!isAuthenticated()) {
      router.replace('/login');
      return;
    }
    setRole(getRole());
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

  const roleLabel = (role && ROLE_LABELS[role]) || '담당자';

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-logo" aria-hidden="true">
            🌱
          </span>
          <span>
            <span className="brand-name">틈새알바</span>
            <span className="brand-sub">관제 센터</span>
          </span>
        </div>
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
                <span className="nav-ico" aria-hidden="true">
                  {item.icon}
                </span>
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <div className="org">기관 관제</div>
          <div className="who">{roleLabel}</div>
        </div>
      </aside>
      <div>
        <header className="topbar">
          <strong>기관 관제 대시보드</strong>
          <div className="topbar-actions">
            <span className="refresh-pill" aria-label="5분마다 자동 갱신">
              <span className="dot" aria-hidden="true" />
              5분마다 자동 갱신{clock ? ` · ${clock}` : ''}
            </span>
            <span className="avatar" aria-hidden="true">
              관
            </span>
            <button type="button" className="btn secondary" onClick={logout}>
              로그아웃
            </button>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
