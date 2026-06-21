import { Test } from '@nestjs/testing';
import {
  HealthCheckError,
  HealthCheckService,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { ConfigService } from '@nestjs/config';
import { HealthController } from './health.controller';
import { RedisHealthIndicator } from './redis.health';
import { PrismaService } from '../common/prisma/prisma.service';

/**
 * Health 컨트롤러 단위 테스트.
 * DB/Redis 없이 통과하도록 HealthCheckService 와 인디케이터를 모킹한다.
 */
describe('HealthController', () => {
  async function build(check: jest.Mock) {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: HealthCheckService, useValue: { check } },
        { provide: PrismaHealthIndicator, useValue: { pingCheck: jest.fn() } },
        { provide: RedisHealthIndicator, useValue: { isHealthy: jest.fn() } },
        { provide: PrismaService, useValue: {} },
        {
          provide: ConfigService,
          useValue: {
            get: (k: string) =>
              ({ APP_VERSION: '3.0.0-test', NODE_ENV: 'test' })[k],
          },
        },
      ],
    }).compile();
    return moduleRef.get(HealthController);
  }

  it('DB/Redis 정상 시 status ok 와 version/env 를 포함해 반환한다', async () => {
    const check = jest.fn().mockResolvedValue({
      status: 'ok',
      info: { database: { status: 'up' }, redis: { status: 'up' } },
      error: {},
      details: { database: { status: 'up' }, redis: { status: 'up' } },
    });
    const controller = await build(check);

    const res = await controller.check();

    expect(res.status).toBe('ok');
    expect(res.info?.database?.status).toBe('up');
    expect(res.version).toBe('3.0.0-test');
    expect(res.env).toBe('test');
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('DB 다운 시 terminus 가 던지는 503 에러를 전파한다', async () => {
    const downResult = {
      database: { status: 'down', message: 'connection refused' },
    };
    const check = jest.fn().mockRejectedValue(new HealthCheckError('down', downResult));
    const controller = await build(check);

    await expect(controller.check()).rejects.toBeInstanceOf(HealthCheckError);
  });
});
