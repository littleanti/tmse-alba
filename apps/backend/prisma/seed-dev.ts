/**
 * dev 프로비저닝 시드 (로컬 전용).
 *
 * 목적: 기관 관제 대시보드를 "로그인해서 실제로 보기" 위한 최소 데이터.
 * OTP 로 갓 생성된 agency_admin 은 User.agencyId 가 null 이라 대시보드가 403 을 반환한다
 * (기관 스코프 격리, 설계상 정상). 이 시드는 데모 Agency + B2GProgram 을 만들고
 * dev agency_admin(전화번호 고정)을 그 Agency 에 연결한다.
 *
 * 실행: cd apps/backend && npm run seed:dev   (DATABASE_URL 은 .env 사용)
 * 로그인: 대시보드 http://localhost:4001 → 전화번호 010-5555-7777, 인증코드 000000.
 *   (이미 로그인된 토큰이 있으면 로그아웃 후 재로그인해야 agencyId 가 토큰에 반영된다.)
 *
 * 멱등: 고정 UUID upsert + 전화번호 upsert 라 여러 번 실행해도 안전하다.
 */
import { PrismaClient } from '@prisma/client';
import { normalizePhone } from '../src/modules/auth/auth.util';

const prisma = new PrismaClient();

const AGENCY_ID = '0a9e0000-0000-4000-8000-000000000001';
const PROGRAM_ID = 'b2090000-0000-4000-8000-000000000001';
const DEV_ADMIN_PHONE = '010-5555-7777';

async function main(): Promise<void> {
  const agency = await prisma.agency.upsert({
    where: { id: AGENCY_ID },
    update: { name: '한밭시니어복지센터', type: 'welfare_org', regionCode: '30110' },
    create: {
      id: AGENCY_ID,
      name: '한밭시니어복지센터',
      type: 'welfare_org',
      regionCode: '30110',
    },
  });

  const program = await prisma.b2GProgram.upsert({
    where: { id: PROGRAM_ID },
    update: {
      agencyId: AGENCY_ID,
      programName: '2026 지역 시니어 일자리 시범사업',
      budgetCode: 'B2G-2026-001',
    },
    create: {
      id: PROGRAM_ID,
      agencyId: AGENCY_ID,
      programName: '2026 지역 시니어 일자리 시범사업',
      budgetCode: 'B2G-2026-001',
      periodStart: new Date('2026-01-01'),
      periodEnd: new Date('2026-12-31'),
      supportPolicy: { supportRatio: 0.5, employerRatio: 0.5, note: 'demo seed' },
    },
  });

  const phone = normalizePhone(DEV_ADMIN_PHONE);
  if (!phone) throw new Error(`전화번호 정규화 실패: ${DEV_ADMIN_PHONE}`);

  const admin = await prisma.user.upsert({
    where: { phone },
    update: { role: 'agency_admin', agencyId: AGENCY_ID, authStatus: 'verified' },
    create: {
      phone,
      role: 'agency_admin',
      agencyId: AGENCY_ID,
      name: '데모 기관담당자',
      authStatus: 'verified',
    },
  });

  console.log('[seed:dev] agency =', agency.id, agency.name);
  console.log('[seed:dev] program =', program.id, program.programName);
  console.log('[seed:dev] admin =', admin.phone, 'role=', admin.role, 'agencyId=', admin.agencyId);
  console.log(
    `\n[seed:dev] 로그인: http://localhost:4001 → 전화번호 ${DEV_ADMIN_PHONE}, 인증코드 000000 (기존 세션이 있으면 로그아웃 후 재로그인)`,
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error('[seed:dev] 실패:', e);
    await prisma.$disconnect();
    process.exit(1);
  });
