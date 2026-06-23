import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import {
  OTP_SENDER,
  type OtpSenderPort,
  type OtpSendResult,
} from '../../src/modules/auth/ports/otp-sender.port';

/** 실 OTP 흐름에서 발급된 코드를 가로채는 캡처용 sender(하드코딩 우회 아님 — 실 어댑터 인터페이스 그대로). */
export class CapturingOtpSender implements OtpSenderPort {
  private byPhone = new Map<string, string>();
  async send(phone: string, code: string): Promise<OtpSendResult> {
    this.byPhone.set(phone, code);
    return { channel: 'mock' };
  }
  codeFor(phone: string): string | undefined {
    return this.byPhone.get(phone);
  }
}

export interface BootstrappedApp {
  app: INestApplication;
  prisma: PrismaService;
  otp: CapturingOtpSender;
}

/**
 * 실 DB/Redis 연결 + 외부 OTP 만 캡처용으로 교체한 Nest 앱을 부팅한다.
 * 나머지 외부 의존성(MapProvider, PayoutGateway, STT/TTS 등)은 코드의 Mock/Stub 그대로 사용한다.
 * 포트 바인딩은 하지 않는다(supertest 가 getHttpServer 로 직접 호출).
 */
export async function bootstrapAppWithOtpCapture(): Promise<BootstrappedApp> {
  const otp = new CapturingOtpSender();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(OTP_SENDER)
    .useValue(otp)
    .compile();

  const app = moduleRef.createNestApplication();
  // main.ts 와 동일한 전역 설정(prefix v3 + ValidationPipe)을 재현한다. listen 은 하지 않는다.
  app.setGlobalPrefix('v3');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  await app.init();
  const prisma = app.get(PrismaService);
  return { app, prisma, otp };
}

export interface AuthedUser {
  userId: string;
  accessToken: string;
  refreshToken: string;
  role: string;
}

/**
 * 실 OTP 흐름(POST /v3/auth/otp → 코드 캡처 → POST /v3/auth/verify)으로 JWT 를 발급받는다.
 * MockOtpSender 가 코드를 노출하지 않으므로 CapturingOtpSender 로 가로챈 코드를 사용한다.
 */
export async function loginViaOtp(
  app: INestApplication,
  otp: CapturingOtpSender,
  phone: string,
  role: 'senior' | 'employer' | 'agency_admin' | 'system',
): Promise<AuthedUser> {
  const server = app.getHttpServer();
  const reqOtp = await request(server)
    .post('/v3/auth/otp')
    .send({ phone, role })
    .expect(200);
  const requestId: string = reqOtp.body.requestId;

  const code = otp.codeFor(normalizeForLookup(phone));
  if (!code) throw new Error(`OTP code not captured for ${phone}`);

  const verify = await request(server)
    .post('/v3/auth/verify')
    .send({ requestId, code })
    .expect(200);

  return {
    userId: verify.body.user.id,
    accessToken: verify.body.accessToken,
    refreshToken: verify.body.refreshToken,
    role: verify.body.user.role,
  };
}

/** AuthService.requestOtp 는 normalizePhone(E.164) 후의 번호로 sender 를 호출한다(코드 룩업 키 일치). */
function normalizeForLookup(phone: string): string {
  // 테스트는 항상 +8210... E.164 형태로 전달하므로 그대로 사용한다.
  return phone;
}

export function bearer(token: string): string {
  return `Bearer ${token}`;
}
