import { Inject, Injectable, Logger } from '@nestjs/common';
import { OBJECT_STORAGE_PORT, type ObjectStoragePort } from '../ports/object-storage.port';
import { AuditService } from '../../audit/audit.service';
import { reportToCsvBuffer, reportToPdfBuffer } from '../domain/report-format';
import type { MonthlyReport } from '../domain/report';

export type ExportFormat = 'csv' | 'pdf';

export interface ExportResult {
  status: 'ready';
  format: ExportFormat;
  path: string;
  downloadUrl: string;
  expiresAt: string;
  body: Buffer;
  contentType: string;
}

/**
 * ReportExportService (03_IMPL §M8.7) — CSV/PDF 생성 → Object Storage 업로드 → 서명 URL.
 *
 * 보고서 자동 생성률 계측 훅: 생성 시 카운터 증가 + AuditEvent('report_generated') 기록.
 * 외부 의존성(스토리지)은 ObjectStoragePort 뒤 Mock(LocalObjectStorage)로 주입된다.
 */
@Injectable()
export class ReportExportService {
  private readonly logger = new Logger(ReportExportService.name);
  /** 보고서 자동 생성률 계측(요청 대비 성공 생성). */
  private generatedCount = 0;
  private requestedCount = 0;

  constructor(
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
    private readonly audit: AuditService,
  ) {}

  toCsv(report: MonthlyReport): Buffer {
    return reportToCsvBuffer(report);
  }

  toPdf(report: MonthlyReport): Buffer {
    return reportToPdfBuffer(report);
  }

  /** 리포트 export: 생성 → 업로드 → 감사 기록 → 서명 URL 반환. */
  async export(
    report: MonthlyReport,
    format: ExportFormat,
    actor: string | null = null,
  ): Promise<ExportResult> {
    this.requestedCount++;
    const body = format === 'csv' ? this.toCsv(report) : this.toPdf(report);
    const contentType =
      format === 'csv' ? 'text/csv; charset=utf-8' : 'application/pdf';
    const path = `reports/${report.reportId}.${format}`;

    await this.storage.put(path, body, contentType);
    this.generatedCount++;

    await this.audit.record(
      'report_generated',
      'report',
      report.reportId,
      { format, programId: report.program.id, periodType: report.period.type },
      actor,
    );

    const ttlSeconds = 3600;
    const downloadUrl = await this.storage.signedUrl(path, ttlSeconds);
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

    return { status: 'ready', format, path, downloadUrl, expiresAt, body, contentType };
  }

  /** 보고서 자동 생성률(0~1). 요청 0이면 0. */
  automationRate(): number {
    return this.requestedCount > 0 ? this.generatedCount / this.requestedCount : 0;
  }

  metrics(): { generated: number; requested: number; rate: number } {
    return {
      generated: this.generatedCount,
      requested: this.requestedCount,
      rate: this.automationRate(),
    };
  }
}
