'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

/**
 * 로그인 폼 (03_IMPL §10.2). M1 연동 전까지 제출은 더미 처리하고
 * 보호 레이아웃(/dashboard)으로 이동한다.
 */
export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // TODO(M1): 실제 인증(OTP→JWT). 현재는 더미 통과.
    if (typeof document !== 'undefined') {
      document.cookie = 'tmse_dummy_session=1; path=/';
    }
    router.push('/dashboard');
  }

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: '1.5rem',
      }}
    >
      <section className="panel" style={{ width: '100%', maxWidth: 380 }}>
        <h1 style={{ marginTop: 0, fontSize: '1.5rem' }}>
          틈새알바 기관 관제
        </h1>
        <p style={{ color: 'var(--muted)', marginTop: 0 }}>
          로그인 (M0 더미 — 인증은 M1 연동)
        </p>
        <form onSubmit={handleSubmit}>
          <label
            htmlFor="identifier"
            style={{ display: 'block', marginBottom: 4 }}
          >
            이메일 또는 휴대폰
          </label>
          <input
            id="identifier"
            name="identifier"
            type="text"
            autoComplete="username"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            style={inputStyle}
          />

          <label
            htmlFor="password"
            style={{ display: 'block', margin: '12px 0 4px' }}
          >
            비밀번호
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={inputStyle}
          />

          <button type="submit" style={buttonStyle}>
            로그인
          </button>
        </form>
      </section>
    </main>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 8,
  border: '1px solid var(--border)',
  background: '#0b1220',
  color: 'var(--fg)',
  fontSize: '1rem',
};

const buttonStyle: React.CSSProperties = {
  width: '100%',
  marginTop: 20,
  padding: '12px',
  borderRadius: 8,
  border: 'none',
  background: 'var(--accent)',
  color: '#04263a',
  fontSize: '1rem',
  fontWeight: 700,
  cursor: 'pointer',
};
