import { Module } from '@nestjs/common';

import { DashboardController } from './controllers/dashboard.controller';
import { ReportsController } from './controllers/reports.controller';

import { DashboardService } from './services/dashboard.service';
import { MetricCalculatorService } from './services/metric-calculator.service';
import { MetricCacheService } from './services/metric-cache.service';
import { MetricRollupService } from './services/metric-rollup.service';
import { BudgetService } from './services/budget.service';
import { ReportBuilderService } from './services/report-builder.service';
import { ReportExportService } from './services/report-export.service';

import { DashboardMetricRepository } from './dashboard-metric.repository';
import { DashboardCacheSubscriber } from './events/dashboard-cache.subscriber';

import { METRIC_SOURCE_PORT } from './ports/metric-source.port';
import { METRIC_CACHE_PORT } from './ports/metric-cache.port';
import { OBJECT_STORAGE_PORT } from './ports/object-storage.port';
import { ROLLUP_JOB_PORT } from './ports/rollup-job.port';

import { PrismaMetricSourceAdapter } from './adapters/prisma-metric-source.adapter';
import { InMemoryMetricCacheAdapter } from './adapters/in-memory-metric-cache.adapter';
import { LocalObjectStorageAdapter } from './adapters/local-object-storage.adapter';
import { InMemoryRollupSchedulerAdapter } from './adapters/in-memory-rollup-scheduler.adapter';

/**
 * DashboardModule — 기관 관제 대시보드 (M8, 03_IMPL §M8).
 *
 * 소유: DashboardMetric(스냅샷) + 집계/캐시/리포트 파이프라인 + 소유 엔드포인트 5종.
 * 모든 외부 의존(원천 read / 캐시 / 스토리지 / 스케줄러)은 Port + 어댑터로 주입한다(00_BUILD_CONTEXT §4):
 * - METRIC_SOURCE_PORT  → PrismaMetricSourceAdapter (원천 테이블 read-only 집계)
 * - METRIC_CACHE_PORT   → InMemoryMetricCacheAdapter (Redis 없음 대응; RedisMetricCache 교체 가능)
 * - OBJECT_STORAGE_PORT → LocalObjectStorageAdapter (리포트 보관 Mock)
 * - ROLLUP_JOB_PORT     → InMemoryRollupScheduler (BullMQ 5분 주기 + 일/월 경계 의미 모사)
 *
 * 지표 산출식·예산 분리·리포트 직렬화는 순수 함수(domain/*)가 단일 출처이며 DB 없이 테스트된다.
 */
@Module({
  imports: [],
  controllers: [DashboardController, ReportsController],
  providers: [
    DashboardService,
    MetricCalculatorService,
    MetricCacheService,
    MetricRollupService,
    BudgetService,
    ReportBuilderService,
    ReportExportService,
    DashboardMetricRepository,
    DashboardCacheSubscriber,
    { provide: METRIC_SOURCE_PORT, useClass: PrismaMetricSourceAdapter },
    { provide: METRIC_CACHE_PORT, useClass: InMemoryMetricCacheAdapter },
    { provide: OBJECT_STORAGE_PORT, useClass: LocalObjectStorageAdapter },
    { provide: ROLLUP_JOB_PORT, useClass: InMemoryRollupSchedulerAdapter },
  ],
  exports: [DashboardService, ReportBuilderService, ReportExportService],
})
export class DashboardModule {}
