import { Injectable, Logger } from '@nestjs/common';
import type { OtpSenderPort, OtpSendResult } from '../ports/otp-sender.port';

/**
 * MockOtpSender (03_IMPL §M1.8).
 * 개발/테스트용. 실제 SMS 발송 없이 코드를 로그로만 출력한다.
 * 실연동 어댑터는 동일 인터페이스로 후속 교체(auth-identity.module 의 provider 바인딩만 변경).
 */
@Injectable()
export class MockOtpSender implements OtpSenderPort {
  private readonly logger = new Logger(MockOtpSender.name);

  async send(phone: string, code: string): Promise<OtpSendResult> {
    // 보안: 운영 로그에 평문 코드를 남기지 않도록 dev 한정 디버그 로그.
    this.logger.debug(`[MOCK OTP] ${phone} → code=${code}`);
    return { channel: 'mock' };
  }
}
