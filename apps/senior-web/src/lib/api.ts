/**
 * 백엔드 API 클라이언트 base (시니어 PWA).
 * M0: fetch 래퍼 + /v3/health 핑. 인증 토큰 주입 자리는 M1.
 */

export const API_BASE_URL: string =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3000/v3';

export interface HealthIndicator {
  status: 'up' | 'down';
  message?: string;
}

export interface HealthResponse {
  status: string;
  info?: Record<string, HealthIndicator>;
  error?: Record<string, HealthIndicator>;
  details?: Record<string, HealthIndicator>;
  version?: string;
  env?: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function apiFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const url = path.startsWith('http')
    ? path
    : `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;

  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      // TODO(M1): Authorization: `Bearer ${token}`
      ...init?.headers,
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new ApiError(`request failed: ${res.status}`, res.status);
  }

  return (await res.json()) as T;
}

export function getHealth(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>('/health');
}
