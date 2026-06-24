import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { UpdateSeniorProfileDto } from './dto/update-senior-profile.dto';
import type { UpdateEmployerProfileDto } from './dto/update-employer-profile.dto';

export interface MeResponse {
  id: string;
  role: string;
  name: string | null;
  authStatus: AuthStatus;
  seniorProfile?: unknown;
  employerProfile?: unknown;
  agency?: unknown;
}

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** GET /v3/me (03_IMPL §M1.4.3) — 역할별 User + 프로필 조인. */
  async getMe(userId: string): Promise<MeResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { seniorProfile: true, employerProfile: true, agency: true },
    });
    if (!user) throw new NotFoundException('user not found');

    const base: MeResponse = {
      id: user.id,
      role: user.role,
      name: user.name,
      authStatus: user.authStatus,
    };

    if (user.role === 'senior' && user.seniorProfile) {
      const p = user.seniorProfile;
      base.seniorProfile = {
        homeLat: p.homeLat,
        homeLng: p.homeLng,
        preferredTimeWindows: p.preferredTimeWindows,
        avoidWorkTypes: p.avoidWorkTypes,
        mobilityPreference: p.mobilityPreference,
        accessibilityNeeds: p.accessibilityNeeds,
        fontScale: p.fontScale,
        ttsEnabled: p.ttsEnabled,
        // 계좌 원문/토큰 노출 금지: 등록 여부만 반환.
        payoutAccountRegistered: !!p.payoutAccountRef,
      };
    } else if (user.role === 'employer' && user.employerProfile) {
      const e = user.employerProfile;
      base.employerProfile = {
        businessName: e.businessName,
        businessRegNo: e.businessRegNo,
        bizType: e.bizType,
        defaultSiteLat: e.defaultSiteLat,
        defaultSiteLng: e.defaultSiteLng,
        payoutMethod: e.payoutMethod,
      };
    } else if (user.role === 'agency_admin' && user.agency) {
      base.agency = {
        id: user.agency.id,
        name: user.agency.name,
        type: user.agency.type,
        regionCode: user.agency.regionCode,
      };
    }

    return base;
  }

  /**
   * PUT /v3/me/senior-profile (03_IMPL §M1.6.5) — upsert + 첫 저장 시 pending→verified(active).
   */
  async upsertSeniorProfile(
    userId: string,
    dto: UpdateSeniorProfileDto,
  ): Promise<{ updated: true; authStatus: AuthStatus }> {
    const data: Prisma.SeniorProfileUncheckedCreateInput = { userId };
    if (dto.homeLat !== undefined) data.homeLat = dto.homeLat;
    if (dto.homeLng !== undefined) data.homeLng = dto.homeLng;
    if (dto.preferredTimeWindows !== undefined)
      data.preferredTimeWindows = dto.preferredTimeWindows as unknown as Prisma.InputJsonValue;
    if (dto.avoidWorkTypes !== undefined) data.avoidWorkTypes = dto.avoidWorkTypes;
    if (dto.mobilityPreference !== undefined) data.mobilityPreference = dto.mobilityPreference;
    if (dto.accessibilityNeeds !== undefined)
      data.accessibilityNeeds = dto.accessibilityNeeds as unknown as Prisma.InputJsonValue;
    if (dto.fontScale !== undefined) data.fontScale = dto.fontScale;
    if (dto.ttsEnabled !== undefined) data.ttsEnabled = dto.ttsEnabled;

    const { userId: _u, ...updateData } = data;

    await this.prisma.seniorProfile.upsert({
      where: { userId },
      create: data,
      update: updateData,
    });

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    let authStatus = user?.authStatus ?? AuthStatus.pending;
    if (user && user.authStatus === AuthStatus.pending) {
      const updated = await this.prisma.user.update({
        where: { id: userId },
        data: { authStatus: AuthStatus.verified },
      });
      authStatus = updated.authStatus;
    }

    // payload 는 PII 마스킹된 메타만 기록(원문 좌표/접근성은 마스킹 대상 아님이나, dto 전체를 maskPII 통과).
    await this.audit.record(
      'me.senior_profile.updated',
      'user',
      userId,
      { fields: Object.keys(updateData) },
      userId,
    );

    return { updated: true, authStatus };
  }

  /**
   * PUT /v3/me/employer-profile — upsert + 첫 저장 시 pending→verified(active).
   * upsertSeniorProfile 와 동일 구조.
   */
  async upsertEmployerProfile(
    userId: string,
    dto: UpdateEmployerProfileDto,
  ): Promise<{ updated: true; authStatus: AuthStatus }> {
    const data: Prisma.EmployerProfileUncheckedCreateInput = {
      userId,
      businessName: dto.businessName,
    };
    if (dto.businessRegNo !== undefined) data.businessRegNo = dto.businessRegNo;
    if (dto.bizType !== undefined) data.bizType = dto.bizType;
    if (dto.defaultSiteLat !== undefined) data.defaultSiteLat = dto.defaultSiteLat;
    if (dto.defaultSiteLng !== undefined) data.defaultSiteLng = dto.defaultSiteLng;
    if (dto.payoutMethod !== undefined)
      data.payoutMethod = dto.payoutMethod as Prisma.EmployerProfileUncheckedCreateInput['payoutMethod'];

    const { userId: _u, ...updateData } = data;

    await this.prisma.employerProfile.upsert({
      where: { userId },
      create: data,
      update: updateData,
    });

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    let authStatus = user?.authStatus ?? AuthStatus.pending;
    if (user && user.authStatus === AuthStatus.pending) {
      const updated = await this.prisma.user.update({
        where: { id: userId },
        data: { authStatus: AuthStatus.verified },
      });
      authStatus = updated.authStatus;
    }

    await this.audit.record(
      'me.employer_profile.updated',
      'user',
      userId,
      { fields: Object.keys(updateData) },
      userId,
    );

    return { updated: true, authStatus };
  }
}
