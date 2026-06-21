'use client';

import { useState } from 'react';
import { getHealth } from '@/lib/api';

/**
 * 시니어 홈 — 백엔드 GET /v3/health 호출 버튼/표시.
 * 큰 터치영역(.touch-btn) + ARIA live region 으로 결과를 음성/스크린리더에 전달.
 */
export default function HealthButton() {
  const [state, setState] = useState<'idle' | 'loading' | 'ok' | 'error'>(
    'idle',
  );
  const [detail, setDetail] = useState('');

  async function ping() {
    setState('loading');
    setDetail('');
    try {
      const res = await getHealth();
      setState('ok');
      setDetail(`상태: ${res.status}${res.version ? `, 버전 ${res.version}` : ''}`);
    } catch (err) {
      setState('error');
      setDetail(err instanceof Error ? err.message : '알 수 없는 오류');
    }
  }

  return (
    <div>
      <button
        type="button"
        className="touch-btn"
        onClick={ping}
        disabled={state === 'loading'}
        aria-busy={state === 'loading'}
      >
        {state === 'loading' ? '확인하는 중…' : '서버 연결 확인'}
      </button>

      <p
        role="status"
        aria-live="polite"
        style={{
          marginTop: '1.25rem',
          fontSize: '1.2rem',
          fontWeight: 600,
          color:
            state === 'ok'
              ? 'var(--ok)'
              : state === 'error'
                ? 'var(--err)'
                : 'var(--muted)',
        }}
      >
        {state === 'idle' && '버튼을 누르면 서버 연결을 확인합니다.'}
        {state === 'loading' && '서버에 연결하는 중입니다.'}
        {state === 'ok' && `연결 정상입니다. ${detail}`}
        {state === 'error' && `연결에 실패했습니다. ${detail}`}
      </p>
    </div>
  );
}
