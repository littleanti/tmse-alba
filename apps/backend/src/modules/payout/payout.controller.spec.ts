import { ForbiddenException } from '@nestjs/common';
import { PayoutController } from './payout.controller';
import { WelfareController } from '../welfare/welfare.controller';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

/**
 * RBAC 컨트롤러 테스트 (03_IMPL §M6.9 RBAC).
 * - preview 소유 아님 → 403(서비스 assertOwnership 경유).
 * - welfare-state: senior 타인 조회 → 403, agency_admin seniorId 누락 → 403.
 */
describe('PayoutController RBAC', () => {
  it('preview: 타인 신청 조회 시 서비스가 ForbiddenException', async () => {
    const service = {
      preview: jest.fn(async () => {
        throw new ForbiddenException('not your application');
      }),
    };
    const ctrl = new PayoutController(service as any);
    const senior: AuthUser = { id: 'senior-x', role: 'senior' };
    await expect(
      ctrl.preview(senior, { applicationId: 'app-other' } as any),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('WelfareController RBAC', () => {
  const service = { evaluate: jest.fn(async () => ({ level: 'safe' })) };
  const ctrl = new WelfareController(service as any);

  it('senior 가 타인 seniorId 조회 → 403', async () => {
    const senior: AuthUser = { id: 'senior-1', role: 'senior' };
    await expect(
      ctrl.welfareState(senior, { seniorId: 'senior-2' } as any),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('senior 본인 조회 → 통과(자신 id 로 강제)', async () => {
    const senior: AuthUser = { id: 'senior-1', role: 'senior' };
    await ctrl.welfareState(senior, {} as any);
    expect(service.evaluate).toHaveBeenCalledWith('senior-1', expect.any(Number));
  });

  it('agency_admin 이 seniorId 누락 → 403', async () => {
    const admin: AuthUser = { id: 'admin-1', role: 'agency_admin' };
    await expect(ctrl.welfareState(admin, {} as any)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('agency_admin 이 seniorId 지정 → 해당 시니어 평가', async () => {
    const admin: AuthUser = { id: 'admin-1', role: 'agency_admin' };
    await ctrl.welfareState(admin, { seniorId: 'senior-9', year: 2026 } as any);
    expect(service.evaluate).toHaveBeenCalledWith('senior-9', 2026);
  });
});
