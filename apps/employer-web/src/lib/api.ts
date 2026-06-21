/**
 * 백엔드 API 클라이언트 (구인자 PWA, M1 인증 연동).
 *
 * - 토큰 저장/주입(헤더) 로직 포함(권한 분리 데모용).
 * - 인증: POST /v3/auth/otp · /verify, GET /v3/me (03_IMPL §M1.4).
 * - 사업자 정보·기본 작업지 핀: M1 백엔드는 employer-profile 쓰기
 *   엔드포인트를 소유하지 않으므로(M2 공고 등록 시 좌표 재사용),
 *   본 화면은 입력값을 로컬에 보관해 데모하고 GET /v3/me 로 읽어 표시한다.
 *   (00_BUILD_CONTEXT §4 외부의존성/지도 Stub, §5 DB 없음 대응)
 */

export const API_BASE_URL: string =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3000/v3';

/* ────────────────────────────── 토큰 저장 ────────────────────────────── */

const ACCESS_KEY = 'tmse_employer_access';
const REFRESH_KEY = 'tmse_employer_refresh';

export function saveTokens(accessToken: string, refreshToken?: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) window.localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ACCESS_KEY);
}

export function clearTokens(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
}

export function isAuthenticated(): boolean {
  return !!getAccessToken();
}

/* ────────────────────────────── fetch 래퍼 ───────────────────────────── */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiFetchOptions extends RequestInit {
  auth?: boolean;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const { auth, headers, ...init } = options;
  const url = path.startsWith('http')
    ? path
    : `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;

  const mergedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };
  if (auth) {
    const token = getAccessToken();
    if (token) mergedHeaders.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...init, headers: mergedHeaders, cache: 'no-store' });

  if (!res.ok) {
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      body = undefined;
    }
    throw new ApiError(describeError(res.status), res.status, body);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function describeError(status: number): string {
  switch (status) {
    case 400:
      return '입력 정보를 확인해 주세요.';
    case 401:
      return '로그인이 필요합니다.';
    case 403:
      return '권한이 없습니다.';
    case 404:
      return '인증 요청을 찾을 수 없습니다.';
    case 410:
      return '인증번호가 만료되었습니다.';
    case 423:
      return '인증 시도가 초과되었습니다. 잠시 후 다시 시도해 주세요.';
    case 429:
      return '요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.';
    default:
      return `요청에 실패했습니다. (오류 ${status})`;
  }
}

/* ────────────────────────────── Health ───────────────────────────────── */

export interface HealthResponse {
  status: string;
  version?: string;
  env?: string;
}

export function getHealth(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>('/health');
}

/* ───────────────────────────── 인증 (M1) ─────────────────────────────── */

export type AppRole = 'senior' | 'employer' | 'agency_admin';
export type AuthStatusValue = 'pending' | 'verified' | 'suspended';

export interface RequestOtpResponse {
  requestId: string;
  expiresInSec: number;
  channel: string;
}

export interface AuthUser {
  id: string;
  role: AppRole;
  authStatus: AuthStatusValue;
}

export interface VerifyOtpResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresInSec: number;
  user: AuthUser;
  isNewUser: boolean;
}

export function requestOtp(
  phone: string,
  role: AppRole = 'employer',
): Promise<RequestOtpResponse> {
  return apiFetch<RequestOtpResponse>('/auth/otp', {
    method: 'POST',
    body: JSON.stringify({ phone, role }),
  });
}

export async function verifyOtp(
  requestId: string,
  code: string,
): Promise<VerifyOtpResponse> {
  const result = await apiFetch<VerifyOtpResponse>('/auth/verify', {
    method: 'POST',
    body: JSON.stringify({ requestId, code }),
  });
  saveTokens(result.accessToken, result.refreshToken);
  return result;
}

/* ───────────────────────────── /v3/me ────────────────────────────────── */

export type PayoutMethod = 'bank_transfer' | 'prepaid' | 'agency_settle';

export interface EmployerProfile {
  businessName?: string;
  businessRegNo?: string | null;
  bizType?: string | null;
  defaultSiteLat?: number | null;
  defaultSiteLng?: number | null;
  payoutMethod?: PayoutMethod;
}

export interface MeResponse {
  id: string;
  role: AppRole;
  name: string | null;
  authStatus: AuthStatusValue;
  employerProfile?: EmployerProfile;
}

export function getMe(): Promise<MeResponse> {
  return apiFetch<MeResponse>('/me', { auth: true });
}

/* ─────────────── 사업자 정보·작업지 핀 (로컬 보관, M1 데모) ───────────── */

const EMPLOYER_PROFILE_KEY = 'tmse_employer_profile';

/** 로컬에 보관한 사업자 정보(M1 백엔드 쓰기 엔드포인트 부재 대응). */
export function saveEmployerProfileLocal(profile: EmployerProfile): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(EMPLOYER_PROFILE_KEY, JSON.stringify(profile));
}

export function loadEmployerProfileLocal(): EmployerProfile | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(EMPLOYER_PROFILE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as EmployerProfile;
  } catch {
    return null;
  }
}
