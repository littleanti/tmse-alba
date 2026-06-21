'use client';

import { useMemo } from 'react';
import { encodeQr } from '@/lib/qr';

/**
 * 탑승 QR 렌더 (03_IMPL §M5.7.1 "탑승 QR" 화면).
 * - 서버 발급 JWS 토큰(boardingToken)을 QR 매트릭스로 인코딩해 큰 정사각으로 표시.
 * - 기사님께 보여주는 용도 → 화면 밝기/대비 강조, 흰 배경 위 검은 모듈 고정
 *   (다크모드여도 QR 가독성을 위해 흰 바탕을 강제한다).
 * - SVG 한 장(rect 묶음)으로 그려 캔버스 없이 SSR/접근성 친화.
 */
export default function BoardingQr({
  token,
  size = 280,
  label = '탑승 QR 코드',
}: {
  token: string;
  size?: number;
  label?: string;
}) {
  const matrix = useMemo(() => {
    try {
      return encodeQr(token);
    } catch {
      return null;
    }
  }, [token]);

  if (!matrix) {
    return (
      <p role="alert" className="status-err" style={{ fontSize: '1.2rem' }}>
        QR 코드를 만들 수 없습니다. 화면을 새로고침해 주세요.
      </p>
    );
  }

  const quiet = 4; // 표준 여백(quiet zone) 4 모듈
  const dim = matrix.size + quiet * 2;
  const cell = size / dim;

  // 검은 모듈을 path 로 묶어 DOM 노드를 줄인다.
  let d = '';
  for (let r = 0; r < matrix.size; r++) {
    for (let c = 0; c < matrix.size; c++) {
      if (matrix.modules[r][c]) {
        const x = (c + quiet) * cell;
        const y = (r + quiet) * cell;
        d += `M${x.toFixed(2)} ${y.toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`;
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      style={{
        display: 'block',
        margin: '0 auto',
        borderRadius: '0.75rem',
        boxShadow: '0 0 0 4px #ffffff',
      }}
    >
      <rect x="0" y="0" width={size} height={size} fill="#ffffff" />
      <path d={d} fill="#000000" />
    </svg>
  );
}
