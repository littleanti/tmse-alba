import {
  BadRequestException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';
import { AuthStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OTP_SENDER, type OtpSenderPort } from './ports/otp-sender.port';
import {
  OTP_STORE,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_SEC,
  type OtpStore,
} from './otp-store.port';
import {
  RATE_LIMITER,
  RateLimitExceededError,
  type RateLimiter,
} from './rate-limiter.port';
import { genNumericCode, hashOtpCode, normalizePhone, verifyOtpCode } from './auth.util';
import type { AppRole } from '../../common/decorators/roles.decorator';

/** access 토큰 만료(초). 명세 §M1.6.2 (15분). */
export const ACCESS_TTL_SEC = 15 * 60;
/** refresh 토큰 만료. 명세 §M1.6.2 (14일). */
export const REFRESH_TTL = '14d';

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresInSec: number;
}

export interface RequestOtpResult {
  requestId: string;
  expiresInSec: number;
  channel: 'sms' | 'mock';
}

export interface VerifyResult extends IssuedTokens {
  user: { id: string; role: AppRole; authStatus: AuthStatus };
  isNewUser: boolean;
}

/** OTP 시도 잠금 시그널(컨트롤러에서 423 Locked 로 매핑). */
export class OtpLockedError extends Error {
  constructor() {
    super('otp locked');
    this.name = 'OtpLockedError';
  }
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    @Inject(OTP_SENDER) private readonly otpSender: OtpSenderPort,
    @Inject(OTP_STORE) private readonly otpStore: OtpStore,
    @Inject(RATE_LIMITER) private readonly rateLimiter: RateLimiter,
  ) {}

  /** OTP 발급 (03_IMPL §M1.6.1). 형식 오류 400, 레이트리밋 초과 429. */
  async requestOtp(phone: string, role?: AppRole): Promise<RequestOtpResult> {
    const e164 = normalizePhone(phone);
    if (!e164) throw new BadRequestException('invalid phone format');

    try {
      await this.rateLimiter.assert(`otp:rl:${e164}`, { perMinute: 3, perDay: 10 });
    } catch (err) {
      if (err instanceof RateLimitExceededError) {
        throw err; // 컨트롤러/필터에서 429 로 매핑
      }
      throw err;
    }

    // 03_IMPL §M1.8: 개발/테스트 환경에서는 고정 코드 '000000' 을 발급(프런트 안내·E2E 와 계약 일치).
    // 운영(production)에서는 반드시 난수. (DEV_FIXED_OTP=off 로 dev 에서도 비활성 가능.)
    const useFixedDevCode =
      process.env.NODE_ENV !== 'production' && process.env.DEV_FIXED_OTP !== 'off';
    const code = useFixedDevCode ? '000000' : genNumericCode(6);
    const requestId = `otp_${randomUUID()}`;
    const salt = requestId;
    await this.otpStore.set(
      requestId,
      {
        phone: e164,
        codeHash: hashOtpCode(code, salt),
        salt,
        attempts: 0,
        role,
        expiresAt: Date.now() + OTP_TTL_SEC * 1000,
      },
      OTP_TTL_SEC,
    );

    const { channel } = await this.otpSender.send(e164, code);
    return { requestId, expiresInSec: OTP_TTL_SEC, channel };
  }

  /** OTP 검증 + 사용자 조회/생성 + JWT 발급 (03_IMPL §M1.6.2). */
  async verifyOtp(requestId: string, code: string): Promise<VerifyResult> {
    const rec = await this.otpStore.get(requestId);
    if (!rec) throw new NotFoundException('otp request not found'); // 404 (없음/만료/1회용 소비)
    if (Date.now() > rec.expiresAt) {
      await this.otpStore.del(requestId);
      throw new GoneException('otp expired'); // 410
    }
    if (rec.attempts >= OTP_MAX_ATTEMPTS) {
      throw new OtpLockedError(); // 423
    }

    const ok = verifyOtpCode(code, rec.salt, rec.codeHash);
    if (!ok) {
      const attempts = await this.otpStore.incrAttempts(requestId);
      if (attempts !== null && attempts >= OTP_MAX_ATTEMPTS) {
        throw new OtpLockedError(); // 5회째 실패로 잠금 도달 → 423
      }
      throw new BadRequestException('code_mismatch'); // 400
    }

    // 1회용 소비
    await this.otpStore.del(requestId);

    let user = await this.prisma.user.findUnique({ where: { phone: rec.phone } });
    const isNewUser = !user;
    if (!user) {
      user = await this.prisma.user.create({
        data: {
          phone: rec.phone,
          role: (rec.role as UserRole) ?? UserRole.senior,
          authStatus: AuthStatus.pending,
        },
      });
    }

    const tokens = this.issueTokens(user.id, user.role, user.authStatus, user.agencyId);
    await this.audit.record('auth.verify.success', 'user', user.id, { isNewUser }, user.id);

    return {
      ...tokens,
      user: { id: user.id, role: user.role as AppRole, authStatus: user.authStatus },
      isNewUser,
    };
  }

  /**
   * access(15m) + refresh(14d, 회전) 발급.
   * agency_admin 의 기관 스코프(M8 대시보드 가드)를 위해 agencyId 를 access 토큰에 담는다(있으면).
   */
  issueTokens(
    userId: string,
    role: UserRole,
    authStatus: AuthStatus,
    agencyId?: string | null,
  ): IssuedTokens {
    const accessToken = this.jwt.sign(
      { sub: userId, role, authStatus, ...(agencyId ? { agencyId } : {}) },
      { expiresIn: ACCESS_TTL_SEC },
    );
    const refreshToken = this.jwt.sign(
      { sub: userId, typ: 'refresh' },
      { expiresIn: REFRESH_TTL },
    );
    return { accessToken, refreshToken, tokenType: 'Bearer', expiresInSec: ACCESS_TTL_SEC };
  }

  /** refresh 토큰 회전 (03_IMPL §M1.6 refresh 회전). */
  async refresh(refreshToken: string): Promise<IssuedTokens> {
    let payload: { sub?: string; typ?: string };
    try {
      payload = await this.jwt.verifyAsync(refreshToken);
    } catch {
      throw new UnauthorizedException('invalid refresh token');
    }
    if (payload.typ !== 'refresh' || !payload.sub) {
      throw new UnauthorizedException('not a refresh token');
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) throw new UnauthorizedException('user not found');
    if (user.authStatus === AuthStatus.suspended) {
      throw new UnauthorizedException('user suspended');
    }
    // 새 access + 새 refresh 발급(회전).
    return this.issueTokens(user.id, user.role, user.authStatus, user.agencyId);
  }
}
