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

/** PUT /v3/me/employer-profile 요청 (businessName 필수). */
export interface UpdateEmployerProfileInput {
  businessName: string;
  businessRegNo?: string | null;
  bizType?: string | null;
  defaultSiteLat?: number | null;
  defaultSiteLng?: number | null;
  payoutMethod?: PayoutMethod;
}

export interface UpdateEmployerProfileResponse {
  updated: boolean;
  authStatus: AuthStatusValue;
}

/** PUT /v3/me/employer-profile — 사업자 정보·기본 작업지 핀 저장. */
export function updateEmployerProfile(
  input: UpdateEmployerProfileInput,
): Promise<UpdateEmployerProfileResponse> {
  return apiFetch<UpdateEmployerProfileResponse>('/me/employer-profile', {
    method: 'PUT',
    auth: true,
    body: JSON.stringify(input),
  });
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

/* ─────────────────────────── 공고 등록 (M2) ──────────────────────────── */
/**
 * 03_IMPL §M2.3 의 POST /v3/jobs · GET /v3/jobs/{id} · POST /v3/jobs/{id}/close
 * 와 일치하는 클라이언트 타입/호출. enum 값은 백엔드 job.enums.ts 와 동일.
 */

export type JobWorkType =
  | 'harvest'
  | 'sorting'
  | 'cleaning'
  | 'dishwashing'
  | 'packing'
  | 'etc';
export type JobIntensity = 'low' | 'medium' | 'high';
export type JobPosture = 'sitting' | 'standing' | 'mixed' | 'bending';
export type JobLoadWeight = 'none' | 'light' | 'medium' | 'heavy';
export type JobStatus = 'open' | 'matching' | 'filled' | 'done' | 'cancelled';

export interface JobCoordinate {
  lat: number;
  lng: number;
  address?: string | null;
}

/** POST /v3/jobs 요청 본문 (03_IMPL §M2.3.1). */
export interface CreateJobInput {
  title: string;
  workType: JobWorkType;
  intensity?: JobIntensity;
  posture?: JobPosture;
  loadWeight?: JobLoadWeight;
  accessibilityTags?: string[];
  wagePerDay: number;
  workDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  headcount: number;
  site: JobCoordinate;
  pickupRequired?: boolean;
  pickup?: JobCoordinate;
  programId?: string | null;
  recurrenceRule?: Record<string, unknown> | null;
}

/** POST/GET 응답 (03_IMPL §M2.3.1 응답 스키마). */
export interface JobResponse {
  id: string;
  employerId: string;
  programId: string | null;
  title: string;
  workType: JobWorkType;
  intensity: JobIntensity;
  posture: JobPosture;
  loadWeight: JobLoadWeight;
  accessibilityTags: string[];
  wagePerDay: number;
  workDate: string;
  startTime: string;
  endTime: string;
  headcount: number;
  site: JobCoordinate;
  pickupRequired: boolean;
  pickup: JobCoordinate | null;
  recurrenceRule: Record<string, unknown> | null;
  sourceJobId: string | null;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  recommendationCount: number;
  confirmedCount: number;
}

export interface CloseJobResponse {
  id: string;
  status: JobStatus;
  closedAt?: string;
}

/** POST /v3/jobs — 아이콘 기반 공고 생성. 201. */
export function createJob(input: CreateJobInput): Promise<JobResponse> {
  return apiFetch<JobResponse>('/jobs', {
    method: 'POST',
    auth: true,
    body: JSON.stringify(input),
  });
}

/** GET /v3/jobs/{id} — 등록 후 조회. */
export function getJob(id: string): Promise<JobResponse> {
  return apiFetch<JobResponse>(`/jobs/${id}`, { auth: true });
}

/** POST /v3/jobs/{id}/close — 공고 종료(멱등). */
export function closeJob(id: string, reason?: string): Promise<CloseJobResponse> {
  return apiFetch<CloseJobResponse>(`/jobs/${id}/close`, {
    method: 'POST',
    auth: true,
    body: JSON.stringify(reason ? { reason } : {}),
  });
}

/* ─────────────── 추천·확정 인원 (M4 /v3/jobs/{id}/recommendations) ─────────────── */
/*
 * 백엔드 계약: 03_IMPL §M4.4.4 (GET /v3/jobs/{id}/recommendations).
 * 응답 키는 RecommendationsService(recommendations.service.ts)와 1:1(snake_case).
 * 시니어 PII 는 마스킹(이름·연락처 비노출, trust_band 로 추상화).
 */

export type ApplicationStatus =
  | 'applied'
  | 'confirmed'
  | 'cancelled'
  | 'no_show'
  | 'completed';

export type TrustBand = 'low' | 'mid' | 'high';

export interface RecommendationCandidate {
  senior_masked_name: string;
  rank: number;
  score: number;
  application_status: ApplicationStatus | 'none';
  distance_m: number;
  trust_band: TrustBand;
}

export interface JobRecommendationsResponse {
  job_id: string;
  headcount: number;
  confirmed_count: number;
  applied_count: number;
  status: string;
  candidates: RecommendationCandidate[];
}

/**
 * GET /v3/jobs/{id}/recommendations — 구인자 추천 후보·확정 인원 현황.
 * 본인 공고만(403 타인). 정원 충족 시 status='filled'.
 */
export function getJobRecommendations(
  jobId: string,
): Promise<JobRecommendationsResponse> {
  return apiFetch<JobRecommendationsResponse>(`/jobs/${jobId}/recommendations`, {
    auth: true,
  });
}

/* ─────────────── 목록 내비게이션 (M2 /v3/jobs/mine · M4 /v3/jobs/{id}/workers) ─────────────── */
/*
 * 백엔드 계약: 03_IMPL §M2.3.4 (GET /v3/jobs/mine) · §M4.5 (GET /v3/jobs/{id}/workers).
 * 응답 키는 JobSummaryDto / JobWorkersView 와 1:1(camelCase). 시니어 PII 는 마스킹.
 * ProofStatus·ApplicationStatus·JobWorkType·JobStatus 타입은 위에서 정의한 것을 재사용.
 */

/** GET /v3/jobs/mine 항목 — 내 공고 목록 요약. */
export interface JobSummary {
  id: string;
  title: string;
  workType: JobWorkType;
  workDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  status: JobStatus;
  headcount: number;
  confirmedCount: number; // applications.status === 'confirmed'
  appliedCount: number; // applications.status === 'applied'
}

/** GET /v3/jobs/mine — 내 공고 목록(workDate desc → createdAt desc). 본인 공고만. */
export function listMyJobs(): Promise<{ jobs: JobSummary[] }> {
  return apiFetch<{ jobs: JobSummary[] }>('/jobs/mine', { auth: true });
}

/** GET /v3/jobs/{id}/workers 항목 — 근무자 출근/검증 상태(PII 마스킹). */
export interface JobWorker {
  applicationId: string;
  seniorMaskedName: string; // 실명/연락처 비노출
  applicationStatus: ApplicationStatus; // confirmed|completed|no_show 등
  proofStatus: ProofStatus | null; // WorkCompletionProof 없으면 null
  verificationScore: number | null; // WorkCompletionProof.verificationScore 또는 null
  confirmedAt: string | null; // ISO 또는 null
}

/**
 * GET /v3/jobs/{id}/workers — 공고별 근무자 목록(출근/검증 상태).
 * 본인 공고만(403 타인). confirmed/completed/no_show 만 노출, confirmedAt asc.
 */
export function getJobWorkers(
  jobId: string,
): Promise<{ jobId: string; headcount: number; confirmedCount: number; workers: JobWorker[] }> {
  return apiFetch<{
    jobId: string;
    headcount: number;
    confirmedCount: number;
    workers: JobWorker[];
  }>(`/jobs/${jobId}/workers`, { auth: true });
}

/** 마지막 등록 일당 기억(1분 등록 프리필). */
const LAST_WAGE_KEY = 'tmse_employer_last_wage';

export function saveLastWage(wage: number): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LAST_WAGE_KEY, String(wage));
}

export function loadLastWage(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(LAST_WAGE_KEY);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/* ─────────────── 근무 완료 전자확인 (M5 attendance) ─────────────── */
/*
 * 백엔드 계약: 03_IMPL §M5.4.4·§M5.4.5 (attendance.controller.ts).
 * 응답 키는 백엔드 서비스 View(CompletionConfirmResult·ProofView)와 1:1(camelCase).
 * 구인자는 해당 공고 소유자만 호출 가능(403 타인). 멱등: 2회 호출도 200.
 */

export type ProofStatus =
  | 'pending'
  | 'pending_auto_retry'
  | 'verified'
  | 'rejected_or_no_show';

export interface VerificationSignals {
  qrNfc: number;
  geofence: number;
  timeWindow: number;
  employerConfirm: number;
}

/** POST /v3/applications/{id}/completion-confirm 응답(CompletionConfirmResult). */
export interface CompletionConfirmResponse {
  applicationId: string;
  employerConfirmRecorded: boolean;
  proof: {
    verificationScore: number;
    status: Exclude<ProofStatus, 'pending'>;
    signals: VerificationSignals;
  };
}

/**
 * POST /v3/applications/{id}/completion-confirm — 구인자 근무 완료 전자확인.
 * 200(멱등): 2회 호출도 1회만 기록되고 동일 확인 상태 반환(T13).
 * 403: 공고 소유자 아님, 404: 신청/공고 없음.
 */
export function completionConfirm(
  applicationId: string,
  confirmed: boolean,
  note?: string,
): Promise<CompletionConfirmResponse> {
  return apiFetch<CompletionConfirmResponse>(
    `/applications/${applicationId}/completion-confirm`,
    {
      method: 'POST',
      auth: true,
      body: JSON.stringify({
        confirmed,
        ...(note ? { note } : {}),
        clientEventTime: new Date().toISOString(),
      }),
    },
  );
}

/** GET /v3/applications/{id}/completion-proof 응답(ProofView, §M5.4.5). */
export interface CompletionProofResponse {
  applicationId: string;
  status: ProofStatus;
  verificationScore: number;
  signals: VerificationSignals;
  checkInEventId: string | null;
  checkOutEventId: string | null;
  ruleVersion: string;
  createdAt: string;
}

/**
 * GET /v3/applications/{id}/completion-proof — 출근 검증 증빙·신호 분해 조회.
 * 확인 전 출근 신호 요약(QR/지오펜스/시간) 표시에 사용. 404: 증빙 미생성.
 */
export function getCompletionProof(
  applicationId: string,
): Promise<CompletionProofResponse> {
  return apiFetch<CompletionProofResponse>(
    `/applications/${applicationId}/completion-proof`,
    { auth: true },
  );
}

/* ───────────────── 지급 미리보기 (M6 payout) ───────────────── */
/*
 * 백엔드 계약: 03_IMPL §M6.3.1 (payout.controller.ts GET /v3/payouts/preview).
 * 구인자는 본인 공고의 신청만 조회 가능(403 타인). 완료 증빙(verified) 필요.
 * 응답 키는 payout.service.ts 와 1:1(camelCase). 금액은 원(KRW) 정수.
 * 세율·비율·금액은 서버 WelfareRule 룰 테이블 출처(클라이언트 계산/하드코딩 없음).
 */

export interface PayoutPreviewResponse {
  applicationId: string;
  year: number;
  ruleVersions: Record<string, number>;
  gross: number; // 세전 일당
  taxable: number; // 과세표준
  tax: number; // 원천세
  supportAmount: number; // 기관 지원금
  employerAmount: number; // 구인자 부담액
  net: number; // 시니어 실지급액
  notice: string;
}

/**
 * GET /v3/payouts/preview — 지급 예정·구인자 부담액 미리보기.
 * 400/409: 완료 증빙 없음(아직 근무 미확인), 403: 본인 공고 아님,
 * 404: 신청 없음, 422: 룰 부재.
 */
export function getPayoutPreview(
  applicationId: string,
): Promise<PayoutPreviewResponse> {
  return apiFetch<PayoutPreviewResponse>(
    `/payouts/preview?applicationId=${encodeURIComponent(applicationId)}`,
    { auth: true },
  );
}
