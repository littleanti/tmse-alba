import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** 라우트를 인증/RBAC 가드에서 면제한다(예: /v3/health). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
