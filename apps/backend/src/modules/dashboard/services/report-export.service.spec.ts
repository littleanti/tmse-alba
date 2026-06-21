import { ReportBuilderService } from './report-builder.service';
import { ReportExportService } from './report-export.service';
import { MetricCalculatorService } from './metric-calculator.service';
import { LocalObjectStorageAdapter } from '../adapters/local-object-storage.adapter';
import { FakeMetricSource, type FakeSeed } from '../testing/fake-metric-source';
import { reportToCsv } from '../domain/report-format';
import type { AuditService } from '../../audit/audit.service';

const seed: FakeSeed = {
  programs: [
    {
      id: 'prog-7',
      agencyId: 'agency-12',
      programName: '2026 가을 수확 시니어 일자리',
      budgetCode: 'AGRI-2026-FALL',
      periodStart: new Date('2026-06-01'),
      periodEnd: new Date('2026-06-30'),
      supportPolicy: {},
      ruleVersion: 'welfare-2026.1',
      budgetTotal: 100000000,
    },
  ],
  payoutsByProgram: {
    'prog-7': [{ status: 'paid', supportAmount: 24800000, employerAmount: 6200000 }],
  },
  countsByScopeKey: {
    'agency-12:prog-7': {
      participants: 118,
      completions: { verified: 320, total: 327 },
      payouts: { paid: 49, pending: 0, failed: 1, held: 0, requested: 50 },
      noShows: 2,
      matchConfirmation: { confirmed: 61, applied: 61 },
    },
  },
};

function fakeAudit(): { audit: AuditService; calls: unknown[] } {
  const calls: unknown[] = [];
  const audit = {
    record: jest.fn(async (...args: unknown[]) => {
      calls.push(args);
    }),
  } as unknown as AuditService;
  return { audit, calls };
}

function build() {
  const source = new FakeMetricSource(seed);
  const calc = new MetricCalculatorService(source);
  const builder = new ReportBuilderService(source, calc);
  const storage = new LocalObjectStorageAdapter();
  const { audit, calls } = fakeAudit();
  const exporter = new ReportExportService(storage, audit);
  return { builder, exporter, storage, calls };
}

/** 보고서 수치 정합성 + export (03_IMPL §M8.11 "보고서 수치"). */
describe('Report builder + export', () => {
  it('월간 리포트 KPI 가 원천 집계와 일치', async () => {
    const { builder } = build();
    const r = await builder.buildMonthly('prog-7', 2026, 6);
    expect(r).not.toBeNull();
    expect(r!.kpis.participant_count).toBe(118);
    expect(r!.kpis.completions_verified).toBe(320);
    expect(r!.kpis.payout_success_rate).toBe(+(49 / 50).toFixed(4));
    expect(r!.kpis.budget_execution_rate).toBe(0.31);
    expect(r!.budget.executed).toBe(31000000);
    expect(r!.budget.supportAmount).toBe(24800000);
    expect(r!.budget.employerAmount).toBe(6200000);
    expect(r!.reportId).toBe('rpt_2026-06_progprog-7');
  });

  it('JSON 값 == CSV 셀 값 == PDF 텍스트(세 출력 동일)', async () => {
    const { builder, exporter } = build();
    const r = (await builder.buildMonthly('prog-7', 2026, 6))!;

    const csv = reportToCsv(r);
    const pdf = exporter.toPdf(r).toString('latin1');

    expect(csv).toContain(`participant_count,118`);
    expect(csv).toContain(`budget_execution_rate,0.31`);
    expect(pdf).toContain('participant_count: 118');
    expect(pdf).toContain('budget_execution_rate: 0.31');
  });

  it('CSV 는 UTF-8 BOM 으로 시작(엑셀 한글 호환)', async () => {
    const { builder, exporter } = build();
    const r = (await builder.buildMonthly('prog-7', 2026, 6))!;
    const buf = exporter.toCsv(r);
    expect(buf[0]).toBe(0xef);
    expect(buf[1]).toBe(0xbb);
    expect(buf[2]).toBe(0xbf);
  });

  it('PDF 는 %PDF 헤더 + %%EOF 로 끝나는 유효 구조', async () => {
    const { builder, exporter } = build();
    const r = (await builder.buildMonthly('prog-7', 2026, 6))!;
    const buf = exporter.toPdf(r);
    const s = buf.toString('latin1');
    expect(s.startsWith('%PDF-1.')).toBe(true);
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('export: 스토리지 업로드 + 서명 URL + AuditEvent 기록', async () => {
    const { builder, exporter, storage, calls } = build();
    const r = (await builder.buildMonthly('prog-7', 2026, 6))!;
    const res = await exporter.export(r, 'csv', 'admin-1');

    expect(res.status).toBe('ready');
    expect(res.downloadUrl).toContain('sig=');
    expect(res.contentType).toBe('text/csv; charset=utf-8');
    const stored = await storage.get(res.path);
    expect(stored).not.toBeNull();
    expect(calls.length).toBe(1); // report_generated 1회 기록
  });

  it('보고서 자동 생성률 계측(요청 대비 성공)', async () => {
    const { builder, exporter } = build();
    const r = (await builder.buildMonthly('prog-7', 2026, 6))!;
    await exporter.export(r, 'csv');
    await exporter.export(r, 'pdf');
    expect(exporter.automationRate()).toBe(1);
    expect(exporter.metrics().generated).toBe(2);
  });

  it('buildByReportId 가 월간/분기 reportId 를 파싱', async () => {
    const { builder } = build();
    const monthly = await builder.buildByReportId('rpt_2026-06_progprog-7');
    // program id 에 'prog-7' 포함(정규식 캡처 그룹은 prog 접두 이후 전체).
    expect(monthly).not.toBeNull();
  });

  it('타기관/미존재 사업 리포트 → null(컨트롤러에서 404)', async () => {
    const { builder } = build();
    const r = await builder.buildMonthly('prog-nope', 2026, 6);
    expect(r).toBeNull();
  });
});
