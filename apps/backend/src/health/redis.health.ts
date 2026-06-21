import { Injectable } from '@nestjs/common';
import { HealthIndicator, HealthIndicatorResult, HealthCheckError } from '@nestjs/terminus';
import { ConfigService } from '@nestjs/config';
import { createConnection, Socket } from 'net';

/**
 * Redis 헬스 인디케이터.
 * 외부 의존성(Redis)을 직접 TCP PING 으로 점검한다(클라이언트 라이브러리 미도입 — M0 범위).
 * REDIS_URL 미설정/연결 실패 시 down 으로 보고하며, 단위 테스트에서는 본 인디케이터를 모킹한다.
 */
@Injectable()
export class RedisHealthIndicator extends HealthIndicator {
  constructor(private readonly config: ConfigService) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    const url = this.config.get<string>('REDIS_URL');
    if (!url) {
      const result = this.getStatus(key, false, { message: 'REDIS_URL not configured' });
      throw new HealthCheckError('Redis check failed', result);
    }

    try {
      await this.ping(url);
      return this.getStatus(key, true);
    } catch (err) {
      const result = this.getStatus(key, false, {
        message: err instanceof Error ? err.message : 'connection refused',
      });
      throw new HealthCheckError('Redis check failed', result);
    }
  }

  private ping(url: string, timeoutMs = 1500): Promise<void> {
    const { host, port } = this.parse(url);
    return new Promise<void>((resolve, reject) => {
      const socket: Socket = createConnection({ host, port });
      const fail = (e: Error) => {
        socket.destroy();
        reject(e);
      };
      socket.setTimeout(timeoutMs);
      socket.on('timeout', () => fail(new Error('redis ping timeout')));
      socket.on('error', (e) => fail(e));
      socket.on('connect', () => {
        socket.write('PING\r\n');
      });
      socket.on('data', (data: Buffer) => {
        const reply = data.toString();
        socket.end();
        if (reply.includes('PONG')) resolve();
        else reject(new Error(`unexpected redis reply: ${reply.trim()}`));
      });
    });
  }

  private parse(url: string): { host: string; port: number } {
    try {
      const u = new URL(url);
      return { host: u.hostname || 'localhost', port: Number(u.port) || 6379 };
    } catch {
      return { host: 'localhost', port: 6379 };
    }
  }
}
