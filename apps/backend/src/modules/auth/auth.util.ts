import { createHash, randomInt } from 'crypto';

/**
 * 휴대폰 번호 정규화 (국내 01X → E.164).
 * 허용 입력: '010-1234-5678', '01012345678', '+821012345678', '821012345678'.
 * 반환: '+8210...' 형태 E.164. 형식 오류면 null.
 */
export function normalizePhone(raw: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  // 숫자와 선행 + 만 남긴다
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/[^\d]/g, '');
  if (!digits) return null;

  // 이미 E.164(+82...) 형태
  if (hasPlus) {
    if (digits.startsWith('82')) {
      const local = '0' + digits.slice(2);
      return normalizeKrLocal(local);
    }
    return null; // 국내 번호만 지원(M1)
  }

  // 82 로 시작하는 국가코드 포함 입력
  if (digits.startsWith('82') && digits.length >= 11) {
    return normalizeKrLocal('0' + digits.slice(2));
  }

  // 국내 로컬 번호(010..., 011...)
  return normalizeKrLocal(digits);
}

/** 국내 로컬 번호('01X........') 를 E.164(+82...) 로 변환. */
function normalizeKrLocal(local: string): string | null {
  // 010/011/016/017/018/019 휴대폰, 10~11자리
  if (!/^01[0-9]\d{7,8}$/.test(local)) return null;
  return '+82' + local.slice(1);
}

/** N자리 숫자 OTP 코드 생성(앞자리 0 허용). */
export function genNumericCode(digits = 6): string {
  const max = 10 ** digits;
  return randomInt(0, max).toString().padStart(digits, '0');
}

/** OTP 코드 해시 (평문 비저장). salt 와 결합해 SHA-256. */
export function hashOtpCode(code: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

/** OTP 해시 비교(타이밍 무관 단순 비교 — 코드 공간이 작아 추가 비용 불필요). */
export function verifyOtpCode(code: string, salt: string, hash: string): boolean {
  return hashOtpCode(code, salt) === hash;
}
