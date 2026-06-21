/**
 * 백엔드 API 클라이언트 (기관 관제 대시보드, M8 + M1 인증 연동).
 *
 * - agency_admin 로그인: OTP 발송(/auth/otp) → 검증(/auth/verify) → JWT 저장.
 *   (백엔드 계약 03_IMPL §M1.4 — Mock OTP 고정코드 000000.)
 * - 대시보드 5종 엔드포인트(03_IMPL §M8.4): overview / programs/{id} /
 *   risk-signals / reports/monthly / reports/export. 모두 Bearer 토큰 필요.
 * - 응답 타입은 backend dashboard.service.ts(OverviewResponse·ProgramResponse·
 *   RiskResponse) 및 domain/report.ts(MonthlyReport)와 1:1 매핑한다.
 */

export const API_BASE_URL: string =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3000/v3';

/* ────────────────────────────── 토큰 저장 ────────────────────────────── */

const ACCESS_KEY = 'tmse_agency_access';
const REFRESH_KEY = 'tmse_agency_refresh';
const ROLE_KEY = 'tmse_agency_role';

export function saveTokens(
  accessToken: string,
  refreshToken?: string,
  role?: string,
): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) window.localStorage.setItem(REFRESH_KEY, refreshToken);
  if (role) window.localStorage.setItem(ROLE_KEY, role);
}

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ACCESS_KEY);
}

export function getRole(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ROLE_KEY);
}

export function clearTokens(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(ROLE_KEY);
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
  /** true 면 저장된 access 토큰을 Authorization 헤더로 주입. */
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

  const res = await fetch(url, {
    ...init,
    headers: mergedHeaders,
    cache: 'no-store',
  });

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

/** 관제 화면용 한국어 오류 메시지. */
function describeError(status: number): string {
  switch (status) {
    case 400:
      return '요청 형식이 올바르지 않습니다.';
    case 401:
      return '로그인이 필요합니다. 다시 인증해 주세요.';
    case 403:
      return '이 기관의 데이터에 접근할 권한이 없습니다.';
    case 404:
      return '요청한 자료를 찾을 수 없습니다.';
    case 410:
      return '인증번호가 만료되었습니다. 다시 받아 주세요.';
    case 423:
      return '인증 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.';
    case 429:
      return '요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.';
    default:
      return `연결에 실패했습니다. (오류 ${status})`;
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

export interface RequestOtpResponse {
  requestId: string;
  expiresInSec: number;
  channel: string;
}

export interface AuthUserInfo {
  id: string;
  role: string;
  authStatus: string;
}

export interface VerifyOtpResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresInSec: number;
  user: AuthUserInfo;
  isNewUser: boolean;
}

/** POST /v3/auth/otp — 기관 담당자 인증번호 발송(role=agency_admin). */
export function requestOtp(phone: string): Promise<RequestOtpResponse> {
  return apiFetch<RequestOtpResponse>('/auth/otp', {
    method: 'POST',
    body: JSON.stringify({ phone, role: 'agency_admin' }),
  });
}

/** POST /v3/auth/verify — 인증번호 검증 → 토큰 발급/저장. */
export async function verifyOtp(
  requestId: string,
  code: string,
): Promise<VerifyOtpResponse> {
  const result = await apiFetch<VerifyOtpResponse>('/auth/verify', {
    method: 'POST',
    body: JSON.stringify({ requestId, code }),
  });
  saveTokens(result.accessToken, result.refreshToken, result.user.role);
  return result;
}

/* ─────────────────────── 대시보드 지표 타입 (M8) ─────────────────────── */

/** 핵심 지표 10종 키(03_IMPL §M8.5.2 — backend metrics.calc METRIC_KEYS 와 동일). */
export type MetricKey =
  | 'auto_apply_completion_rate'
  | 'match_confirmation_rate'
  | 'boarding_confirmation_rate'
  | 'checkin_confirmation_rate'
  | 'work_completion_verification_rate'
  | 'payout_success_rate'
  | 'no_show_rate'
  | 'budget_execution_rate'
  | 'participant_count'
  | 'high_risk_alert_count';

export interface MetricValue {
  value: number;
  numerator: number | null;
  denominator: number | null;
}

export type MetricBundle = Record<MetricKey, MetricValue>;

/* ─────────────────── overview (GET /v3/dashboard/overview) ──────────── */

export interface OverviewResponse {
  agencyId: string;
  period: { type: string; start: string; end: string };
  today: {
    applications: number;
    matchesConfirmed: number;
    boardings: number;
    checkIns: number;
    completionsVerified: number;
    payoutsPaid: number;
  };
  metrics: MetricBundle;
  automation: { automationRate: number; failureRate: number; retrying: number };
  generatedAt: string;
  cache: { hit: boolean; staleSeconds: number };
}

/**
 * GET /v3/dashboard/overview — 기관 전체 오늘 현황 + 핵심 지표 10종 + 자동화 블록.
 * date(YYYY-MM-DD) 지정 시 해당 일자, 없으면 오늘.
 */
export function getOverview(date?: string): Promise<OverviewResponse> {
  const q = date ? `?period=day&date=${encodeURIComponent(date)}` : '';
  return apiFetch<OverviewResponse>(`/dashboard/overview${q}`, { auth: true });
}

/* ────────────── programs (GET /v3/dashboard/programs/{id}) ──────────── */

export interface ProgramResponse {
  programId: string;
  programName: string;
  budgetCode: string;
  period: { start: string; end: string };
  ruleVersion: string | null;
  supportPolicy: Record<string, unknown>;
  participants: { total: number; active: number };
  jobs: { open: number; filled: number; done: number; cancelled: number };
  completion: { verified: number; rejected: number };
  budget: {
    total: number;
    executed: number;
    executionRate: number;
    supportAmount: number;
    employerAmount: number;
    remaining: number;
  };
  payouts: { paid: number; pending: number; failed: number; held: number };
  metrics: {
    no_show_rate: { value: number };
    payout_success_rate: { value: number };
  };
  mapPoints: Array<{ type: string; lat: number; lng: number; count: number }>;
}

/** GET /v3/dashboard/programs/{id} — 사업별 예산·참여자·완료·지급 + 좌표 핀. */
export function getProgram(id: string): Promise<ProgramResponse> {
  return apiFetch<ProgramResponse>(
    `/dashboard/programs/${encodeURIComponent(id)}`,
    { auth: true },
  );
}

/* ──────────── risk-signals (GET /v3/dashboard/risk-signals) ─────────── */

export interface RiskItem {
  id: string;
  type: string;
  severity: string;
  reason: string;
  autoAction: string;
  userId: string | null;
  jobId: string | null;
  programId: string | null;
  createdAt: string;
}

export interface RiskResponse {
  total: number;
  page: number;
  size: number;
  summary: { info: number; warn: number; block: number };
  items: RiskItem[];
}

export interface RiskQuery {
  severity?: string;
  type?: string;
  programId?: string;
  page?: number;
  size?: number;
}

/** GET /v3/dashboard/risk-signals — 위험 신호 목록(필터/요약). */
export function getRiskSignals(query: RiskQuery = {}): Promise<RiskResponse> {
  const params = new URLSearchParams();
  if (query.severity) params.set('severity', query.severity);
  if (query.type) params.set('type', query.type);
  if (query.programId) params.set('programId', query.programId);
  if (query.page) params.set('page', String(query.page));
  if (query.size) params.set('size', String(query.size));
  const qs = params.toString();
  return apiFetch<RiskResponse>(
    `/dashboard/risk-signals${qs ? `?${qs}` : ''}`,
    { auth: true },
  );
}

/* ─────────────── reports/monthly (GET /v3/reports/monthly) ──────────── */

export interface MonthlyReport {
  reportId: string;
  program: { id: string; name: string };
  period: {
    type: 'monthly' | 'quarterly';
    year: number;
    month?: number;
    quarter?: number;
  };
  kpis: {
    participant_count: number;
    completions_verified: number;
    no_show_rate: number;
    payout_success_rate: number;
    budget_execution_rate: number;
  };
  budget: { executed: number; supportAmount: number; employerAmount: number };
  ruleVersion: string | null;
  generatedAt: string;
}

export interface MonthlyReportQuery {
  programId: string;
  year: number;
  month?: number;
  quarter?: number;
}

/** GET /v3/reports/monthly — 월간/분기 보고서 데이터(JSON). */
export function getMonthlyReport(
  query: MonthlyReportQuery,
): Promise<MonthlyReport> {
  const params = new URLSearchParams();
  params.set('programId', query.programId);
  params.set('year', String(query.year));
  if (query.quarter != null) params.set('quarter', String(query.quarter));
  else if (query.month != null) params.set('month', String(query.month));
  params.set('format', 'json');
  return apiFetch<MonthlyReport>(`/reports/monthly?${params.toString()}`, {
    auth: true,
  });
}

/* ──────────────── reports/export (GET /v3/reports/export) ───────────── */

export type ExportFormat = 'csv' | 'pdf';

/**
 * GET /v3/reports/export — CSV/PDF 파일 다운로드.
 * 백엔드는 attachment 본문 + X-Download-Url 헤더를 함께 반환한다(202 호환).
 * 브라우저에서는 응답 Blob 을 받아 직접 저장한다.
 */
export async function exportReport(
  query: MonthlyReportQuery,
  format: ExportFormat,
): Promise<{ blob: Blob; filename: string }> {
  const token = getAccessToken();
  const params = new URLSearchParams();
  params.set('programId', query.programId);
  params.set('year', String(query.year));
  if (query.quarter != null) params.set('quarter', String(query.quarter));
  else if (query.month != null) params.set('month', String(query.month));
  params.set('format', format);

  const res = await fetch(`${API_BASE_URL}/reports/export?${params.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new ApiError(describeError(res.status), res.status);
  }

  const disposition = res.headers.get('Content-Disposition') ?? '';
  const match = /filename="?([^"]+)"?/.exec(disposition);
  const filename = match?.[1] ?? `report.${format}`;
  const blob = await res.blob();
  return { blob, filename };
}
