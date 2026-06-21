'use client';

import { useState } from 'react';
import { getHealth, type HealthResponse } from '@/lib/api';

/**
 * 백엔드 연결 확인 위젯 (03_IMPL §10.2).
 * 버튼 클릭 시에만 /v3/health 를 호출한다 → 빌드 시 외부 호출 없음.
 */
export default function HealthWidget() {
  const [state, setState] = useState<'idle' | 'loading' | 'ok' | 'error'>(
    'idle',
  );
  const [data, setData] = useState<HealthResponse | null>(null);
  const [message, setMessage] = useState<string>('');

  async function ping() {
    setState('loading');
    setMessage('');
    try {
      const res = await getHealth();
      setData(res);
      setState('ok');
    } catch (err) {
      setData(null);
      setState('error');
      setMessage(err instanceof Error ? err.message : 'unknown error');
    }
  }

  return (
    <section className="panel">
      <h2 style={{ marginTop: 0 }}>백엔드 연결 확인</h2>
      <button
        type="button"
        onClick={ping}
        disabled={state === 'loading'}
        style={{
          padding: '10px 16px',
          borderRadius: 8,
          border: 'none',
          background: 'var(--accent)',
          color: '#04263a',
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        {state === 'loading' ? '확인 중…' : 'GET /v3/health 호출'}
      </button>

      <div style={{ marginTop: 16 }} aria-live="polite">
        {state === 'ok' && data && (
          <p style={{ color: '#4ade80' }}>
            연결 정상 — status: {data.status}
            {data.version ? `, version: ${data.version}` : ''}
          </p>
        )}
        {state === 'error' && (
          <p style={{ color: '#f87171' }}>연결 실패 — {message}</p>
        )}
        {state === 'idle' && (
          <p style={{ color: 'var(--muted)' }}>
            버튼을 눌러 백엔드 헬스를 확인하세요.
          </p>
        )}
      </div>
    </section>
  );
}
