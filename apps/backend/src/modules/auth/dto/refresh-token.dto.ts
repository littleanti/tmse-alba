import { IsString, MinLength } from 'class-validator';

/** POST /v3/auth/refresh 요청 — refresh 토큰 회전. */
export class RefreshTokenDto {
  @IsString()
  @MinLength(1)
  refreshToken!: string;
}
