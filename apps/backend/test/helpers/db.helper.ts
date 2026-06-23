import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { WELFARE_RULE_SEED } from '../../src/modules/welfare/welfare-rule.seed';

/**
 * 통합 테스트용 도메인 테이블 목록(자식→부모는 CASCADE 로 일괄 정리).
 * PostgreSQL 실제 테이블명(@@map) 기준. spatial_ref_sys / _prisma_migrations 등 시스템·확장 테이블은 제외.
 */
const DOMAIN_TABLES = [
  'automation_failure',
  'risk_signal',
  'trust_score',
  'dashboard_metric',
  'work_completion_proof',
  'boarding_event',
  'attendance_event',
  'mobility_plan',
  'payout',
  'wage_record',
  'welfare_rule',
  'match_recommendation',
  'application',
  'voice_intent',
  'audit_event',
  'job',
  'b2g_program',
  'senior_profile',
  'employer_profile',
  'users',
  'agency',
] as const;

/**
 * 모든 도메인 테이블을 TRUNCATE ... RESTART IDENTITY CASCADE 로 비운다(테스트 격리).
 * 단일 TRUNCATE 문에 모든 테이블을 나열해 FK 순서 의존 없이 원자적으로 정리한다.
 */
export async function truncateAll(prisma: PrismaService): Promise<void> {
  const list = DOMAIN_TABLES.map((t) => `"${t}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE;`);
}

/**
 * 지급 계산에 필요한 참조 데이터(WelfareRule)를 재적재한다.
 * welfare-rule.seed.ts 의 단일 출처를 그대로 사용해 DB-룰 일치를 보장한다.
 */
export async function seedWelfareRules(prisma: PrismaService): Promise<void> {
  for (const r of WELFARE_RULE_SEED) {
    await prisma.welfareRule.create({
      data: {
        year: r.year,
        ruleKey: r.ruleKey,
        thresholdValue: r.thresholdValue,
        formulaJson: r.formulaJson as Prisma.InputJsonValue,
        sourceNote: r.sourceNote,
        ruleVersion: r.ruleVersion,
        effectiveFrom: new Date(r.effectiveFrom),
      },
    });
  }
}

/** 깨끗한 상태로 초기화: 전체 truncate 후 참조 데이터 재시드. */
export async function resetDb(prisma: PrismaService): Promise<void> {
  await truncateAll(prisma);
  await seedWelfareRules(prisma);
}

/**
 * 실 DB/Redis 에 연결된 Nest 애플리케이션을 부팅한다(외부 서비스는 코드의 Mock/Stub 그대로).
 * - ConfigModule 이 .env 를 로드해 PrismaService 가 라이브 PostgreSQL 에 연결한다.
 * - 포트 바인딩(listen)은 하지 않는다. supertest 는 app.getHttpServer() 로 직접 호출한다.
 */
export async function bootstrapApp(): Promise<{
  app: INestApplication;
  prisma: PrismaService;
}> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('v3');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  await app.init();
  const prisma = app.get(PrismaService);
  return { app, prisma };
}
