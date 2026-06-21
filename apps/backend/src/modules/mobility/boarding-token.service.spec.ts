import { JwtService } from '@nestjs/jwt';
import { BadRequestException, GoneException, UnauthorizedException } from '@nestjs/common';
import { BoardingTokenService } from './boarding-token.service';

describe('BoardingTokenService (M5 §6.1, T9)', () => {
  const jwt = new JwtService({ secret: 'test-secret-boarding' });
  const svc = new BoardingTokenService(jwt);

  const appId = '11111111-1111-1111-1111-111111111111';
  const planId = '22222222-2222-2222-2222-222222222222';
  const seniorId = '33333333-3333-3333-3333-333333333333';
  // 픽업을 근미래로 두어 발급 윈도우[pickup-20m, pickup+30m]가 "지금"을 포함하게 한다.
  const pickup = new Date(Date.now() + 5 * 60_000);

  it('발급 → 검증 라운드트립(클레임 일치, jti 보유)', () => {
    const issued = svc.issue(appId, planId, seniorId, pickup, 20, 30);
    expect(issued.token).toBeTruthy();
    expect(issued.jti).toHaveLength(36); // uuid
    expect(new Date(issued.expiresAt).getTime()).toBe(pickup.getTime() + 30 * 60_000);

    const claims = svc.verify(issued.token);
    expect(claims).toEqual({
      applicationId: appId,
      mobilityPlanId: planId,
      seniorId,
      jti: issued.jti,
    });
  });

  it('T9: 만료 토큰 → 410 (GoneException)', () => {
    // 픽업이 과거이고 afterMin 이 음수면 exp 가 이미 지난 토큰을 만든다.
    const past = new Date(Date.now() - 60 * 60_000);
    const issued = svc.issue(appId, planId, seniorId, past, 20, -30); // exp = past-30m
    expect(() => svc.verify(issued.token)).toThrow(GoneException);
  });

  it('T9: 서명 위조 → 401 (UnauthorizedException)', () => {
    const issued = svc.issue(appId, planId, seniorId, pickup, 20, 30);
    const other = new JwtService({ secret: 'attacker-secret' });
    const forged = other.sign(
      { iss: 'tmse-mobility', sub: seniorId, aud: 'boarding', app: appId, mp: planId, jti: 'x' },
      { noTimestamp: true },
    );
    expect(() => svc.verify(forged)).toThrow(UnauthorizedException);
    // 변조된 본문(다른 서명) 도 401
    const tampered = issued.token.slice(0, -3) + 'abc';
    expect(() => svc.verify(tampered)).toThrow(UnauthorizedException);
  });

  it('aud 불일치(attendance 토큰) → 400 (BadRequestException)', () => {
    const wrongAud = jwt.sign(
      { iss: 'tmse-mobility', sub: seniorId, aud: 'attendance', app: appId, mp: planId, jti: 'a' },
      { noTimestamp: true },
    );
    expect(() => svc.verify(wrongAud)).toThrow(BadRequestException);
  });

  it('iss 불일치 → 400', () => {
    const wrongIss = jwt.sign(
      { iss: 'evil', sub: seniorId, aud: 'boarding', app: appId, mp: planId, jti: 'a' },
      { noTimestamp: true },
    );
    expect(() => svc.verify(wrongIss)).toThrow(BadRequestException);
  });

  it('형식 오류(app/mp 누락) → 400', () => {
    const malformed = jwt.sign(
      { iss: 'tmse-mobility', sub: seniorId, aud: 'boarding', jti: 'a' },
      { noTimestamp: true },
    );
    expect(() => svc.verify(malformed)).toThrow(BadRequestException);
  });
});
