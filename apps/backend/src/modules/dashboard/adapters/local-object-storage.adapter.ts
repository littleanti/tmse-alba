import { Injectable } from '@nestjs/common';
import { createHmac } from 'crypto';
import type { ObjectStoragePort } from '../ports/object-storage.port';

/**
 * LocalObjectStorage (03_IMPL §M8.9) — Object Storage Mock(인메모리/로컬).
 *
 * 리포트 파일을 프로세스 메모리에 보관하고 결정적 서명 URL 을 반환한다(실연동 시
 * 클라우드 오브젝트 스토리지 어댑터로 교체, 비즈니스 로직 불변). 서명은 path+expiry 의
 * HMAC 으로 위변조를 막는 의미만 모사한다(테스트/데모 충분).
 */
@Injectable()
export class LocalObjectStorageAdapter implements ObjectStoragePort {
  private readonly store = new Map<string, { body: Buffer; contentType: string }>();
  private readonly secret = 'tmse-local-storage-sign-key';
  private readonly baseUrl = 'https://storage.local.tmse/reports';

  async put(path: string, body: Buffer, contentType: string): Promise<void> {
    this.store.set(path, { body, contentType });
  }

  async get(path: string): Promise<{ body: Buffer; contentType: string } | null> {
    return this.store.get(path) ?? null;
  }

  async signedUrl(path: string, ttlSeconds: number): Promise<string> {
    const expiresAt = Date.now() + ttlSeconds * 1000;
    const sig = createHmac('sha256', this.secret)
      .update(`${path}:${expiresAt}`)
      .digest('hex')
      .slice(0, 32);
    const clean = path.replace(/^reports\//, '');
    return `${this.baseUrl}/${clean}?expires=${expiresAt}&sig=${sig}`;
  }
}
