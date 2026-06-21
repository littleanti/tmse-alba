import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { MeController } from './me.controller';
import { AuthService } from './auth.service';
import { ProfileService } from './profile.service';
import { PayoutAccountService } from './payout-account.service';
import { OTP_SENDER } from './ports/otp-sender.port';
import { PAYOUT_TOKENIZER } from './ports/payout-tokenizer.port';
import { OTP_STORE } from './otp-store.port';
import { RATE_LIMITER, InMemoryRateLimiter } from './rate-limiter.port';
import { MockOtpSender } from './adapters/mock-otp-sender';
import { MockPayoutTokenizer } from './adapters/mock-payout-tokenizer';
import { RedisOtpStore, REDIS_CLIENT, type RedisLikeClient } from './adapters/redis-otp-store';
import { InMemoryRedisClient } from './adapters/in-memory-redis-client';

/**
 * AuthModule — Auth/Identity (M1).
 *
 * 외부 의존성은 모두 Port + DI 토큰으로 주입한다(03_IMPL §M1 전략 §8):
 * - OTP_SENDER       → MockOtpSender (실연동 시 SMS 어댑터로 교체)
 * - PAYOUT_TOKENIZER → MockPayoutTokenizer (실연동 시 PG/뱅킹 토큰 어댑터로 교체)
 * - OTP_STORE        → RedisOtpStore (이 환경엔 Redis 가 없어 InMemoryRedisClient 로 구동)
 * - RATE_LIMITER     → InMemoryRateLimiter (실연동 시 Redis INCR/EXPIRE 로 교체)
 *
 * JwtModule 은 app.module 에서 global 로 등록되어 있어 JwtService 를 그대로 주입받는다.
 * JWT 검증/req.user 주입은 M0 의 글로벌 JwtAuthGuard 가 담당한다(JwtStrategy 역할).
 */
@Module({
  controllers: [AuthController, MeController],
  providers: [
    AuthService,
    ProfileService,
    PayoutAccountService,
    { provide: OTP_SENDER, useClass: MockOtpSender },
    { provide: PAYOUT_TOKENIZER, useClass: MockPayoutTokenizer },
    { provide: RATE_LIMITER, useClass: InMemoryRateLimiter },
    // Redis OTP 저장소 + (모의) Redis 클라이언트
    { provide: REDIS_CLIENT, useClass: InMemoryRedisClient },
    {
      provide: OTP_STORE,
      useFactory: (client: RedisLikeClient) => new RedisOtpStore(client),
      inject: [REDIS_CLIENT],
    },
  ],
  exports: [AuthService],
})
export class AuthModule {}
