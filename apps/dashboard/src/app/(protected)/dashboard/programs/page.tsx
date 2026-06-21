'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Program 인덱스 (/dashboard/programs).
 * 소유 엔드포인트에 사업 목록 API 가 없으므로(03_IMPL §M8.4 는 programs/{id} 단건만 정의),
 * 사업 ID 입력으로 상세 화면으로 이동한다. 기관 스코프는 서버가 강제(타기관 404).
 */
export default function ProgramsIndexPage() {
  const router = useRouter();
  const [id, setId] = useState('');

  function go(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = id.trim();
    if (trimmed) router.push(`/dashboard/programs/${encodeURIComponent(trimmed)}`);
  }

  return (
    <div>
      <div className="page-head" style={{ marginBottom: 16 }}>
        <h1>사업</h1>
        <p>사업 ID 를 입력하면 예산 집행·참여자·완료·지급 현황을 보여줍니다.</p>
      </div>
      <section className="panel" style={{ maxWidth: 460 }}>
        <form onSubmit={go} style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            style={{ flex: 1 }}
            placeholder="사업 ID (예: 7)"
            value={id}
            onChange={(e) => setId(e.target.value)}
            aria-label="사업 ID"
          />
          <button type="submit" className="btn">
            조회
          </button>
        </form>
        <p className="muted" style={{ marginTop: 12, fontSize: '0.85rem' }}>
          본인 기관 소속 사업만 조회할 수 있습니다. 타 기관 사업은 404 로 차단됩니다.
        </p>
      </section>
    </div>
  );
}
