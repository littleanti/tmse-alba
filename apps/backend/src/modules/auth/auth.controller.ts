import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { AuthService, OtpLockedError } from './auth.service';
import { RateLimitExceededError } from './rate-limiter.port';
import { RequestOtpDto } from './dto/request-otp.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';

/**
 * 인증 컨트롤러 (03_IMPL §M1.4.1~4.2).
 * 모든 라우트는 @Public — JWT/RBAC 가드 면제(인증 진입점).
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('otp')
  @HttpCode(HttpStatus.OK)
  async requestOtp(@Body() dto: RequestOtpDto) {
    try {
      const { requestId, expiresInSec, channel } = await this.auth.requestOtp(
        dto.phone,
        dto.role,
      );
      return { requestId, expiresInSec, channel: channel === 'mock' ? 'sms' : channel };
    } catch (err) {
      if (err instanceof RateLimitExceededError) {
        throw new HttpException('rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS); // 429
      }
      throw err;
    }
  }

  @Public()
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  async verify(@Body() dto: VerifyOtpDto) {
    try {
      const result = await this.auth.verifyOtp(dto.requestId, dto.code);
      return {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        tokenType: result.tokenType,
        expiresInSec: result.expiresInSec,
        user: result.user,
        isNewUser: result.isNewUser,
      };
    } catch (err) {
      if (err instanceof OtpLockedError) {
        throw new HttpException('otp attempts exceeded', 423); // 423 Locked
      }
      throw err;
    }
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshTokenDto) {
    return this.auth.refresh(dto.refreshToken);
  }
}
