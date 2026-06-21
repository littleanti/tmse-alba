/**
 * OTP 발송 Port (03_IMPL §M0.11 / §M1.5).
 * 구현(Mock)은 M1, 실연동은 인증 사업자 계약 후.
 * 비즈니스 로직이 어댑터 교체에 영향받지 않도록 provider 토큰으로 주입한다.
 */
export interface OtpSendResult {
  /** 발송 채널. */
  channel: 'sms' | 'mock';
}

export interface OtpSenderPort {
  /** 지정 전화번호(E.164)로 OTP 코드를 발송한다. */
  send(phone: string, code: string): Promise<OtpSendResult>;
}

export const OTP_SENDER = Symbol('OTP_SENDER');
