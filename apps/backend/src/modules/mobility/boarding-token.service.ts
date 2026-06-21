import {
  BadRequestException,
  GoneException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';

/**
 * BoardingTokenService (03_IMPL §M5.6.1) — 탑승 QR 용 단기 서명 토큰(JWS) 발급·검증.
 *
 * 명세는 ES256(kid 회전) JWS 를 요구하나, 이 환경의 공유 서명 인프라는 @nestjs/jwt(HS256)다.
 * 서명/만료/aud/app·mp·sub 일치/jti 검증 의미는 동일하게 보존하고, 알고리즘만 환경에 맞춘다
 * (00_BUILD_CONTEXT §4 외부 의존성 추상화). 토큰 원본은 저장하지 않고 jti 만 보관한다(TRD §9).
 *
 * 클레임: { iss, sub(seniorId), aud:'boarding', app(applicationId), mp(mobilityPlanId), jti, iat, exp }
 */

export interface IssuedBoardingToken {
  token: string;
  jti: string;
  expiresAt: string; // ISO8601
}

export interface BoardingTokenClaims {
  applicationId: string;
  mobilityPlanId: string;
  seniorId: string;
  jti: string;
}

interface RawBoardingClaims {
  iss: string;
  sub: string;
  aud: string;
  app: string;
  mp: string;
  jti: string;
  iat: number;
  exp: number;
}

const ISS = 'tmse-mobility';
const AUD_BOARDING = 'boarding';

@Injectable()
export class BoardingTokenService {
  constructor(private readonly jwt: JwtService) {}

  /**
   * 탑승 토큰 발급. 만료는 [pickupTime - beforeMin, pickupTime + afterMin] 윈도우(설정값).
   */
  issue(
    applicationId: string,
    mobilityPlanId: string,
    seniorId: string,
    pickupTime: Date,
    beforeMin: number,
    afterMin: number,
  ): IssuedBoardingToken {
    const jti = randomUUID();
    const notBefore = new Date(pickupTime.getTime() - beforeMin * 60_000);
    const expiresAt = new Date(pickupTime.getTime() + afterMin * 60_000);
    const iat = Math.floor(notBefore.getTime() / 1000);
    const exp = Math.floor(expiresAt.getTime() / 1000);

    const token = this.jwt.sign(
      {
        iss: ISS,
        sub: seniorId,
        aud: AUD_BOARDING,
        app: applicationId,
        mp: mobilityPlanId,
        jti,
        iat,
        exp,
      } satisfies RawBoardingClaims,
      { noTimestamp: true }, // iat 를 직접 제어(픽업 기준 윈도우)
    );

    return { token, jti, expiresAt: expiresAt.toISOString() };
  }

  /**
   * 검증 순서(03_IMPL §M5.6.1): 서명 → aud → exp/iat → 형식(app/mp/sub 존재).
   * - 서명 불일치 → 401 (UnauthorizedException)
   * - 만료 → 410 (GoneException)
   * - 형식 오류/aud 불일치 → 400 (BadRequestException)
   * app/mp/sub 의 "값 일치"(요청 대상과 동일한지)는 호출 측(서비스)에서 비교한다.
   * jti 재사용(409)은 DB 유니크(uq_boarding_jti)로 차단한다.
   */
  verify(token: string): BoardingTokenClaims {
    let claims: RawBoardingClaims;
    try {
      claims = this.jwt.verify<RawBoardingClaims>(token);
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'TokenExpiredError') {
        throw new GoneException('boarding token expired'); // 410
      }
      throw new UnauthorizedException('boarding token signature invalid'); // 401
    }

    if (claims.aud !== AUD_BOARDING || claims.iss !== ISS) {
      throw new BadRequestException('boarding token audience/issuer mismatch'); // 400
    }
    if (!claims.app || !claims.mp || !claims.sub || !claims.jti) {
      throw new BadRequestException('boarding token claims malformed'); // 400
    }

    return {
      applicationId: claims.app,
      mobilityPlanId: claims.mp,
      seniorId: claims.sub,
      jti: claims.jti,
    };
  }
}
