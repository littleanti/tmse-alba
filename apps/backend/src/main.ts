import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

/**
 * 부트스트랩.
 * 글로벌 ValidationPipe 등록(글로벌 가드/인터셉터/필터는 app.module 에서 APP_* 토큰으로 등록).
 * 전역 prefix 'v3'. → 헬스 경로는 GET /v3/health.
 *
 * OpenTelemetry(instrumentation.ts)는 본 파일보다 먼저 로드되어야 한다:
 *   node -r ./dist/instrumentation.js dist/main.js  (package.json start 스크립트 참조)
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: false });

  app.setGlobalPrefix('v3');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.enableShutdownHooks();

  const config = app.get(ConfigService);
  const port = Number(config.get<string>('PORT') ?? 3000);
  await app.listen(port);

  new Logger('Bootstrap').log(`tmse-backend listening on :${port} (prefix /v3)`);
}

void bootstrap();
