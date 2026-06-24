/**
 * 백엔드 API 클라이언트 (시니어 PWA, M1 인증·프로필 연동).
 *
 * - 토큰 저장/주입(헤더) 로직 포함(권한 분리 데모용).
 * - 백엔드 계약: 03_IMPL §M1.4 (POST /v3/auth/otp · /verify, GET /v3/me,
 *   PUT /v3/me/senior-profile, PUT /v3/me/payout-account).
 * - 외부 의존성(OTP 발송)은 백엔드 MockOtpSender 뒤 — 고정코드 000000.
 */

export const API_BASE_URL: string =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3000/v3';

/* ────────────────────────────── 토큰 저장 ────────────────────────────── */

const ACCESS_KEY = 'tmse_senior_access';
const REFRESH_KEY = 'tmse_senior_refresh';

export function saveTokens(accessToken: string, refreshToken?: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) window.localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(REFRESH_KEY);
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
    throw new ApiError(
      describeError(res.status),
      res.status,
      body,
    );
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** 시니어가 이해할 수 있는 한국어 오류 메시지로 변환. */
function describeError(status: number): string {
  switch (status) {
    case 400:
      return '입력한 정보를 다시 확인해 주세요.';
    case 401:
      return '로그인이 필요합니다. 다시 인증해 주세요.';
    case 403:
      return '이 기능을 사용할 권한이 없습니다.';
    case 404:
      return '인증 요청을 찾을 수 없습니다. 다시 시도해 주세요.';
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

/** POST /v3/auth/otp — 인증번호 발송 요청. */
export function requestOtp(
  phone: string,
  role: AppRole = 'senior',
): Promise<RequestOtpResponse> {
  return apiFetch<RequestOtpResponse>('/auth/otp', {
    method: 'POST',
    body: JSON.stringify({ phone, role }),
  });
}

/** POST /v3/auth/verify — 인증번호 검증 → 토큰 발급. 성공 시 토큰 저장. */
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

/* ───────────────────────── 프로필 (M1 /v3/me) ────────────────────────── */

export interface TimeWindow {
  day: 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
  from: string;
  to: string;
}

export type MobilityPreference = 'walk' | 'pickup_required' | 'pickup_ok';

export interface AccessibilityNeeds {
  largeTouch?: boolean;
  highContrast?: boolean;
  talkback?: boolean;
}

export interface SeniorProfile {
  homeLat?: number | null;
  homeLng?: number | null;
  preferredTimeWindows?: TimeWindow[];
  avoidWorkTypes?: string[];
  mobilityPreference?: MobilityPreference;
  accessibilityNeeds?: AccessibilityNeeds;
  fontScale?: number;
  ttsEnabled?: boolean;
  payoutAccountRegistered?: boolean;
}

export interface MeResponse {
  id: string;
  role: AppRole;
  name: string | null;
  authStatus: AuthStatusValue;
  seniorProfile?: SeniorProfile;
}

/** GET /v3/me — 내 정보(본인 스코프). */
export function getMe(): Promise<MeResponse> {
  return apiFetch<MeResponse>('/me', { auth: true });
}

export interface UpdateSeniorProfileInput {
  homeLat?: number;
  homeLng?: number;
  preferredTimeWindows?: TimeWindow[];
  avoidWorkTypes?: string[];
  mobilityPreference?: MobilityPreference;
  accessibilityNeeds?: AccessibilityNeeds;
  fontScale?: number;
  ttsEnabled?: boolean;
}

export interface UpdateSeniorProfileResponse {
  updated: boolean;
  authStatus: AuthStatusValue;
}

/** PUT /v3/me/senior-profile — 선호시간/회피작업/통근/접근성/글꼴배율/TTS 저장. */
export function updateSeniorProfile(
  input: UpdateSeniorProfileInput,
): Promise<UpdateSeniorProfileResponse> {
  return apiFetch<UpdateSeniorProfileResponse>('/me/senior-profile', {
    method: 'PUT',
    auth: true,
    body: JSON.stringify(input),
  });
}

/* ─────────────────────── 음성 접수 (M3 /v3/voice) ────────────────────── */
/*
 * 백엔드 계약: 03_IMPL §M3.3·M3.4 (POST /v3/voice/intents).
 * 슬롯 스키마/응답 형태는 apps/backend voice 모듈의 타입과 1:1 매핑한다.
 * (slots.types.ts · confirmation.builder.ts · voice-intent-response.dto.ts)
 */

export type IntentType =
  | 'job_search'
  | 'check_schedule'
  | 'check_payout'
  | 'unknown';

export type RelativeDay = 'today' | 'tomorrow' | 'day_after_tomorrow';
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type TimeOfDay = 'morning' | 'afternoon' | 'evening';
export type WorkTypeCode =
  | 'harvest'
  | 'sorting'
  | 'cleaning'
  | 'dishwashing'
  | 'packing';
export type DistancePreference = 'near' | 'walkable' | 'pickup_required';
export type Posture = 'sitting' | 'standing';
export type PayoutTiming = 'same_day';
export type PayoutMethodPref = 'bank_account';

export interface DateTimeSlot {
  relativeDay: RelativeDay | null;
  weekday: Weekday | null;
  timeOfDay: TimeOfDay | null;
  matchedTokens: string[];
}
export interface WorkTypeSlot {
  code: WorkTypeCode | null;
  crop: string | null;
  matchedTokens: string[];
}
export interface DistanceSlot {
  preference: DistancePreference | null;
  matchedTokens: string[];
}
export interface WorkIntensitySlot {
  posture: Posture | null;
  noHeavyLoad: boolean;
  matchedTokens: string[];
}
export interface PayoutPreferenceSlot {
  timing: PayoutTiming | null;
  method: PayoutMethodPref | null;
  matchedTokens: string[];
}

export interface ExtractedSlots {
  dateTime: DateTimeSlot;
  workType: WorkTypeSlot;
  distance: DistanceSlot;
  workIntensity: WorkIntensitySlot;
  payoutPreference: PayoutPreferenceSlot;
}

/** 재확인 선택지(큰 글씨 + 아이콘 카드) — confirmation.builder.ts 와 1:1. */
export interface ConfirmationChoice {
  value: string;
  label: string;
  iconRef: string;
}
export interface ConfirmationQuestion {
  slot: string; // 'workType' | 'dateTime.relativeDay' | 'distance.preference'
  questionText: string;
  choices: ConfirmationChoice[];
}
export interface ConfirmationPayload {
  ttsPrompt: string;
  questions: ConfirmationQuestion[];
}

export interface VoiceIntentResponse {
  id: string;
  intentType: IntentType;
  confidence: number;
  needsConfirmation: boolean;
  slots: ExtractedSlots;
  confirmation?: ConfirmationPayload;
}

/** 사용자가 큰 글씨 선택지로 고른 부분 슬롯값(재확인 확정용). */
export interface ResolvedSlots {
  dateTime?: Partial<Pick<DateTimeSlot, 'relativeDay' | 'weekday' | 'timeOfDay'>>;
  workType?: Partial<Pick<WorkTypeSlot, 'code' | 'crop'>>;
  distance?: Partial<Pick<DistanceSlot, 'preference'>>;
  workIntensity?: Partial<Pick<WorkIntensitySlot, 'posture' | 'noHeavyLoad'>>;
  payoutPreference?: Partial<Pick<PayoutPreferenceSlot, 'timing' | 'method'>>;
}

export interface CreateVoiceIntentInput {
  rawText: string;
  audioConsent?: boolean;
  confirmIntentId?: string;
  resolvedSlots?: ResolvedSlots;
}

/**
 * POST /v3/voice/intents — STT 텍스트 → 의도/슬롯/신뢰도.
 * 1차 접수: { rawText }. 재확인 확정: { rawText, confirmIntentId, resolvedSlots }.
 * 음성 원본은 전송하지 않는다(온디바이스 STT 텍스트만). audioConsent 기본 false.
 */
export function postVoiceIntent(
  input: CreateVoiceIntentInput,
): Promise<VoiceIntentResponse> {
  return apiFetch<VoiceIntentResponse>('/voice/intents', {
    method: 'POST',
    auth: true,
    body: JSON.stringify({ audioConsent: false, ...input }),
  });
}

/* ─────────────────────── 자동 매칭 (M4 /v3/match) ────────────────────── */
/*
 * 백엔드 계약: 03_IMPL §M4.4 (POST /v3/match/auto-search,
 * POST /v3/jobs/{id}/apply). 응답 키는 백엔드 컨트롤러(match.controller.ts,
 * application.controller.ts)와 1:1(snake_case) 매핑한다.
 * time_window 는 'morning|afternoon|any'(백엔드 enum, evening 없음 — afternoon 로 합침).
 * work_types 는 job.enums JOB_WORK_TYPES('harvest|sorting|cleaning|dishwashing|packing|etc').
 */

/** auto-search time_window — 백엔드 match.enums TIME_WINDOWS 와 동일. */
export type MatchTimeWindow = 'morning' | 'afternoon' | 'any';

/** auto-search 작업 유형 — 백엔드 job.enums JOB_WORK_TYPES 와 동일. */
export type MatchWorkType =
  | 'harvest'
  | 'sorting'
  | 'cleaning'
  | 'dishwashing'
  | 'packing'
  | 'etc';

/** POST /v3/match/auto-search 조건(슬롯 override, §M4.4.1). */
export interface AutoSearchCriteria {
  work_date?: string; // YYYY-MM-DD
  time_window?: MatchTimeWindow;
  work_types?: MatchWorkType[];
  max_distance_m?: number;
  needs_pickup?: boolean;
  avoid_heavy_lift?: boolean;
}

export interface AutoSearchRequest {
  voice_intent_id?: string;
  criteria?: AutoSearchCriteria;
  limit?: number; // 1~3, 기본 2
}

/** 후보 카드 6정보(일당·시간·작업·통근·작업강도·지급일) — §8.1. */
export interface RecommendedJob {
  job_id: string;
  title?: string;
  work_type?: string;
  wage_per_day?: number;
  work_date?: string;
  start_time?: string;
  end_time?: string;
  work_intensity?: string;
  pickup_required?: boolean;
  payout_day?: string;
  distance_m: number;
}

export interface ScoreBreakdown {
  distance_score: number;
  work_fit_score: number;
  mobility_score: number;
  schedule_score: number;
  trust_score: number;
  welfare_safety_score: number;
}

export interface MatchRecommendation {
  recommendation_id: string | null;
  rank: number;
  job: RecommendedJob;
  score: number;
  breakdown: ScoreBreakdown;
}

export interface AutoSearchResponse {
  recommendations: MatchRecommendation[];
  shown_at: string;
  elapsed_ms: number;
}

/**
 * POST /v3/match/auto-search — 음성/명시 조건으로 후보 1~3개 자동 산출.
 * voice_intent_id 있으면 그 슬롯 기준 + criteria override. 둘 다 없으면 프로필 폴백.
 */
export function autoSearch(req: AutoSearchRequest): Promise<AutoSearchResponse> {
  return apiFetch<AutoSearchResponse>('/match/auto-search', {
    method: 'POST',
    auth: true,
    body: JSON.stringify(req),
  });
}

export type ApplicationStatus =
  | 'applied'
  | 'confirmed'
  | 'cancelled'
  | 'no_show'
  | 'completed';

export interface ApplyResponse {
  application_id: string;
  status: ApplicationStatus;
  job_id: string;
  applied_at: string;
}

/**
 * POST /v3/jobs/{id}/apply — 후보 수락·원터치 신청.
 * 201 신규 / 200 멱등(이미 활성 신청). 410 추천 만료, 409 정원 마감/공고 종료.
 */
export function applyToJob(
  jobId: string,
  recommendationId?: string | null,
): Promise<ApplyResponse> {
  return apiFetch<ApplyResponse>(`/jobs/${jobId}/apply`, {
    method: 'POST',
    auth: true,
    body: JSON.stringify(
      recommendationId ? { recommendation_id: recommendationId } : {},
    ),
  });
}

/* ─────────────────── 내 일정·신청 취소 (시니어 일정) ───────────────────── */
/*
 * 백엔드 계약(시니어 일정/취소):
 * - GET  /v3/me/applications        — 내 일정·신청 현황(본인 스코프, @Roles('senior')).
 * - POST /v3/applications/{id}/cancel — 시니어 본인 신청 취소(멱등 200, illegal 409).
 * 응답 키는 백엔드 schedule.controller / application.controller 와 1:1 매핑한다.
 */

/** GET /v3/me/applications 의 일정 1건(ScheduleItem) — 백엔드 계약과 1:1. */
export interface ScheduleItem {
  applicationId: string;
  status: Extract<ApplicationStatus, 'applied' | 'confirmed'>;
  appliedAt: string;
  confirmedAt: string | null;
  job: {
    jobId: string;
    title: string;
    workType: string;
    workDate: string; // YYYY-MM-DD
    startTime: string; // HH:mm
    endTime: string; // HH:mm
    wagePerDay: number;
    pickupRequired: boolean;
    siteAddress: string | null;
  };
}

/**
 * GET /v3/me/applications — 내 일정·신청 현황(본인, applied/confirmed).
 * 정렬: workDate asc, startTime asc(서버 보장).
 */
export function listMySchedule(): Promise<{ applications: ScheduleItem[] }> {
  return apiFetch<{ applications: ScheduleItem[] }>('/me/applications', {
    auth: true,
  });
}

/** POST /v3/applications/{id}/cancel 응답. */
export interface CancelApplicationResponse {
  applicationId: string;
  status: ApplicationStatus; // 'cancelled'
  cancelReason: string; // 'senior_cancel'
  closedAt: string;
}

/**
 * POST /v3/applications/{id}/cancel — 시니어 본인 신청 취소.
 * reason: 카테고리('sick'|'family'|'transport'|'other') 또는 자유텍스트(선택).
 * 이미 cancelled 면 멱등 200 동일 반환, no_show/completed 등 종단이면 409.
 */
export function cancelApplication(
  applicationId: string,
  reason?: string,
): Promise<CancelApplicationResponse> {
  return apiFetch<CancelApplicationResponse>(
    `/applications/${applicationId}/cancel`,
    {
      method: 'POST',
      auth: true,
      body: JSON.stringify(reason ? { reason } : {}),
    },
  );
}

/* ──────────────── 통근·출근 (M5 mobility/attendance) ─────────────────── */
/*
 * 백엔드 계약: 03_IMPL §M5.4 (mobility.controller.ts / attendance.controller.ts).
 * 응답 키는 백엔드 서비스 View 타입(MobilityPlanView·AttendanceEventResult·ProofView)과
 * 1:1(camelCase) 매핑한다. 좌표는 lat/lng 분리 숫자(서버 내부는 geography 저장).
 */

export type MobilityStatus = 'planned' | 'boarding' | 'arrived' | 'failed';
export type BoardingMethod = 'qr' | 'nfc' | 'gps' | 'ble';
export type AttendanceType = 'check_in' | 'check_out';
export type AttendanceMethod = 'qr' | 'nfc' | 'gps' | 'employer_confirm';
export type ProofStatus =
  | 'pending'
  | 'pending_auto_retry'
  | 'verified'
  | 'rejected_or_no_show';

export interface LatLng {
  lat: number;
  lng: number;
}

/** GET /v3/applications/{id}/mobility-plan 응답(MobilityPlanView, §M5.4.1). */
export interface MobilityPlanResponse {
  applicationId: string;
  status: MobilityStatus;
  pickup: { lat: number; lng: number; time: string };
  vehicleRef: string | null;
  routeSeq: number | null;
  site: { lat: number; lng: number };
  boardingToken: string;
  boardingTokenExpiresAt: string;
  prepNotes: string[];
  returnGuide: string;
}

/**
 * GET /v3/applications/{id}/mobility-plan — 픽업 정보 + 탑승 QR 토큰.
 * 404: 계획 미생성(확정 직후), 403: 본인 신청 아님.
 */
export function getMobilityPlan(
  applicationId: string,
): Promise<MobilityPlanResponse> {
  return apiFetch<MobilityPlanResponse>(
    `/applications/${applicationId}/mobility-plan`,
    { auth: true },
  );
}

/** POST /v3/boarding-events 응답(BoardingEventResult, §M5.4.2). */
export interface BoardingEventResponse {
  boardingEventId: string;
  mobilityPlanId: string;
  method: BoardingMethod;
  confidence: number;
  mobilityStatus: MobilityStatus;
  eventTime: string;
}

/**
 * POST /v3/boarding-events — 탑승 토큰 검증 → BoardingEvent + planned→boarding.
 * 401 서명 불일치, 409 jti 재사용(중복 탑승), 410 만료, 422 NFC/BLE 격리.
 */
export function postBoardingEvent(input: {
  boardingToken: string;
  method: BoardingMethod;
  geo?: LatLng;
  clientEventTime?: string;
}): Promise<BoardingEventResponse> {
  return apiFetch<BoardingEventResponse>('/boarding-events', {
    method: 'POST',
    auth: true,
    body: JSON.stringify(input),
  });
}

/** POST /v3/attendance-events 응답(AttendanceEventResult, §M5.4.3). */
export interface AttendanceEventResponse {
  attendanceEventId: string;
  applicationId: string;
  type: AttendanceType;
  method: AttendanceMethod;
  confidence: number;
  geofenceInside: boolean;
  timeWindowOk: boolean;
}

/**
 * POST /v3/attendance-events — 출근/퇴근 기록(+검증 점수 재계산 트리거).
 * 도착(출근) 시 Geolocation 좌표를 geo 로 POST(03_IMPL §M5.4.3).
 */
export function postAttendanceEvent(input: {
  applicationId: string;
  type: AttendanceType;
  method: AttendanceMethod;
  siteToken?: string;
  geo?: LatLng;
  clientEventTime?: string;
}): Promise<AttendanceEventResponse> {
  return apiFetch<AttendanceEventResponse>('/attendance-events', {
    method: 'POST',
    auth: true,
    body: JSON.stringify(input),
  });
}

/** GET /v3/applications/{id}/completion-proof 응답(ProofView, §M5.4.5). */
export interface CompletionProofResponse {
  applicationId: string;
  status: ProofStatus;
  verificationScore: number;
  signals: {
    qrNfc: number;
    geofence: number;
    timeWindow: number;
    employerConfirm: number;
  };
  checkInEventId: string | null;
  checkOutEventId: string | null;
  ruleVersion: string;
  createdAt: string;
}

/**
 * GET /v3/applications/{id}/completion-proof — 출근 검증 증빙/신호 분해 조회.
 * 404: 증빙 미생성(아직 검증 전).
 */
export function getCompletionProof(
  applicationId: string,
): Promise<CompletionProofResponse> {
  return apiFetch<CompletionProofResponse>(
    `/applications/${applicationId}/completion-proof`,
    { auth: true },
  );
}

/* ───────────────── 지급·복지 (M6 payout/welfare) ───────────────── */
/*
 * 백엔드 계약: 03_IMPL §M6.3 (payout.controller.ts / welfare.controller.ts).
 * - GET /v3/me/wallet?year=        — 지급 예정/완료 내역 + 누적 소득 (S 본인).
 * - GET /v3/payouts/preview?applicationId= — 지급 미리보기(세전/세금/지원/부담/실지급) (S,E,A).
 * - GET /v3/compliance/welfare-state?year= — 복지 위험 상태('자격 판정 아님' 고지) (S 본인,A).
 * 응답 키는 백엔드 서비스(payout.service.ts·welfare.service.ts)와 1:1(camelCase).
 * 금액은 원(KRW) 정수. 어떤 세율·금액도 클라이언트에 하드코딩하지 않는다(서버 룰 테이블 출처).
 */

/** Payout 상태 머신(03_IMPL §M6.6, TRD §8.5). */
export type PayoutStatus =
  | 'pending'
  | 'requested'
  | 'paid'
  | 'failed'
  | 'retrying'
  | 'held';

/** GET /v3/me/wallet 의 지급 1건(03_IMPL §M6.3.3). */
export interface WalletPayoutItem {
  payoutId: string;
  workDate: string | null; // YYYY-MM-DD
  net: number;
  status: PayoutStatus;
  paidAt?: string; // ISO, status=paid 일 때만
}

export interface WalletResponse {
  cumulativeIncome: {
    year: number;
    grossSum: number;
    netSum: number;
  };
  payouts: WalletPayoutItem[];
}

/**
 * GET /v3/me/wallet — 시니어 지급 예정/완료 내역 + 누적 소득(본인 스코프).
 * year 미지정 시 서버가 올해로 처리.
 */
export function getWallet(year?: number): Promise<WalletResponse> {
  const q = year ? `?year=${year}` : '';
  return apiFetch<WalletResponse>(`/me/wallet${q}`, { auth: true });
}

/** GET /v3/payouts/preview 응답(03_IMPL §M6.3.1). */
export interface PayoutPreviewResponse {
  applicationId: string;
  year: number;
  ruleVersions: Record<string, number>;
  gross: number;
  taxable: number;
  tax: number;
  supportAmount: number;
  employerAmount: number;
  net: number;
  notice: string;
}

/**
 * GET /v3/payouts/preview — 지급 미리보기(완료 증빙 verified 필요).
 * 400/409: 완료 증빙 없음, 403: 본인 신청 아님, 404: 신청 없음, 422: 룰 부재.
 */
export function getPayoutPreview(
  applicationId: string,
): Promise<PayoutPreviewResponse> {
  return apiFetch<PayoutPreviewResponse>(
    `/payouts/preview?applicationId=${encodeURIComponent(applicationId)}`,
    { auth: true },
  );
}

/** 복지 위험 등급(03_IMPL §M6.3.4). */
export type WelfareLevel = 'safe' | 'caution' | 'warn' | 'near_limit';

/** GET /v3/compliance/welfare-state 응답(03_IMPL §M6.3.4). */
export interface WelfareStateResponse {
  year: number;
  ruleKey: string;
  ruleVersion: number;
  cumulativeIncome: number;
  threshold: number;
  level: WelfareLevel;
  easyMessage: string;
  disclaimer: string;
}

/**
 * GET /v3/compliance/welfare-state — 복지 위험 상태(본인 스코프).
 * 위험 안내일 뿐 복지 수급 '자격 판정'이 아님(disclaimer 항상 동봉).
 */
export function getWelfareState(year?: number): Promise<WelfareStateResponse> {
  const q = year ? `?year=${year}` : '';
  return apiFetch<WelfareStateResponse>(`/compliance/welfare-state${q}`, {
    auth: true,
  });
}
