import { SetMetadata } from '@nestjs/common';

export type AppRole = 'senior' | 'employer' | 'agency_admin' | 'system';

export const ROLES_KEY = 'roles';

/** 핸들러/컨트롤러에 허용 역할을 지정한다(RBAC, TRD §9.2). */
export const Roles = (...roles: AppRole[]) => SetMetadata(ROLES_KEY, roles);
