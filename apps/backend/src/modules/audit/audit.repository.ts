import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuditQueryDto } from './dto/audit-query.dto';

export interface AuditEventView {
  id: string;
  actorType: string;
  actorId: string | null;
  eventType: string;
  entityType: string;
  entityId: string | null;
  payloadHash: string | null;
  correlationId: string | null;
  ruleVersion: string | null;
  createdAt: string;
}

export interface AuditEventPage {
  page: number;
  total: number;
  items: AuditEventView[];
}

const PAGE_SIZE = 20;

/**
 * AuditRepository (03_IMPL §M9.4.1) — 감사 이벤트 read.
 * DB 가 없거나 조회 실패 시 빈 페이지를 반환해 부트/요청이 깨지지 않게 한다(00_BUILD_CONTEXT §5).
 */
@Injectable()
export class AuditRepository {
  private readonly logger = new Logger(AuditRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async query(q: AuditQueryDto): Promise<AuditEventPage> {
    const page = q.page && q.page > 0 ? q.page : 1;
    const where: Record<string, unknown> = {};
    if (q.entityType) where.entity = q.entityType;
    if (q.entityId) where.entityId = q.entityId;
    if (q.eventType) where.eventType = q.eventType;
    const createdAt: Record<string, Date> = {};
    if (q.from) createdAt.gte = new Date(q.from);
    if (q.to) createdAt.lte = new Date(q.to);
    if (Object.keys(createdAt).length > 0) where.createdAt = createdAt;

    try {
      const [total, rows] = await Promise.all([
        this.prisma.auditEvent.count({ where }),
        this.prisma.auditEvent.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * PAGE_SIZE,
          take: PAGE_SIZE,
        }),
      ]);
      return {
        page,
        total,
        items: (rows as unknown[]).map((r) => this.toView(r as Record<string, unknown>)),
      };
    } catch (err) {
      this.logger.debug(
        `audit query 실패(빈 페이지 반환): ${err instanceof Error ? err.message : String(err)}`,
      );
      return { page, total: 0, items: [] };
    }
  }

  private toView(r: Record<string, unknown>): AuditEventView {
    const created = r.createdAt;
    return {
      id: String(r.id),
      actorType: String(r.actorType ?? 'system'),
      actorId: (r.actor as string | null) ?? null,
      eventType: String(r.eventType),
      entityType: String(r.entity),
      entityId: (r.entityId as string | null) ?? null,
      payloadHash: (r.payloadHash as string | null) ?? null,
      correlationId: (r.correlationId as string | null) ?? null,
      ruleVersion: (r.ruleVersion as string | null) ?? null,
      createdAt: created instanceof Date ? created.toISOString() : String(created),
    };
  }
}
