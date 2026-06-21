'use client';

import { useState } from 'react';
import {
  getMonthlyReport,
  exportReport,
  ApiError,
  type MonthlyReport,
  type ExportFormat,
  type MonthlyReportQuery,
} from '@/lib/api';
import { krw, num, pct } from '@/lib/format';
import { MetricCard, Panel } from '@/components/ui';

/**
 * Reports 화면 (/dashboard/reports, 03_IMPL §M8.8).
 * ReportPeriodPicker(연/월·분기) + GenerateButton(reports/monthly) +
 * DownloadButtons(CSV/PDF — reports/export Blob 다운로드).
 */
type PeriodMode = 'monthly' | 'quarterly';

export default function ReportsPage() {
  const now = new Date();
  const [programId, setProgramId] = useState('');
  const [mode, setMode] = useState<PeriodMode>('monthly');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [quarter, setQuarter] = useState(Math.floor(now.getMonth() / 3) + 1);

  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState<ExportFormat | null>(null);
  const [error, setError] = useState('');

  function buildQuery(): MonthlyReportQuery {
    return mode === 'monthly'
      ? { programId: programId.trim(), year, month }
      : { programId: programId.trim(), year, quarter };
  }

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setReport(null);
    if (!programId.trim()) {
      setError('사업 ID 를 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const r = await getMonthlyReport(buildQuery());
      setReport(r);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '보고서 생성 실패');
    } finally {
      setBusy(false);
    }
  }

  async function download(format: ExportFormat) {
    setError('');
    setDownloading(format);
    try {
      const { blob, filename } = await exportReport(buildQuery(), format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '다운로드 실패');
    } finally {
      setDownloading(null);
    }
  }

  const years = [now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2];

  return (
    <div>
      <div className="page-head" style={{ marginBottom: 16 }}>
        <h1>보고서</h1>
        <p>월간/분기 보고서를 생성하고 CSV/PDF 로 내려받습니다.</p>
      </div>

      <Panel title="보고서 기간 선택">
        <form onSubmit={generate} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <input
            className="input"
            placeholder="사업 ID (예: 7)"
            value={programId}
            onChange={(e) => setProgramId(e.target.value)}
            aria-label="사업 ID"
            style={{ width: 140 }}
          />
          <select className="select" value={mode} onChange={(e) => setMode(e.target.value as PeriodMode)} aria-label="기간 유형">
            <option value="monthly">월간</option>
            <option value="quarterly">분기</option>
          </select>
          <select className="select" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="연도">
            {years.map((y) => (
              <option key={y} value={y}>
                {y}년
              </option>
            ))}
          </select>
          {mode === 'monthly' ? (
            <select className="select" value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="월">
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {m}월
                </option>
              ))}
            </select>
          ) : (
            <select className="select" value={quarter} onChange={(e) => setQuarter(Number(e.target.value))} aria-label="분기">
              {[1, 2, 3, 4].map((q) => (
                <option key={q} value={q}>
                  {q}분기
                </option>
              ))}
            </select>
          )}
          <button type="submit" className="btn" disabled={busy}>
            {busy ? '생성 중…' : '보고서 생성'}
          </button>
        </form>
        {error && (
          <p className="status-err" role="alert" style={{ marginTop: 12 }}>
            {error}
          </p>
        )}
      </Panel>

      {report && (
        <>
          <Panel
            title={`${report.program.name} — ${report.period.year}년 ${
              report.period.month ? `${report.period.month}월` : `${report.period.quarter}분기`
            }`}
            actions={
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn secondary" onClick={() => download('csv')} disabled={downloading !== null}>
                  {downloading === 'csv' ? '다운로드 중…' : 'CSV 다운로드'}
                </button>
                <button type="button" className="btn secondary" onClick={() => download('pdf')} disabled={downloading !== null}>
                  {downloading === 'pdf' ? '다운로드 중…' : 'PDF 다운로드'}
                </button>
              </div>
            }
          >
            <p className="muted" style={{ marginTop: 0 }}>
              보고서 ID: {report.reportId} · 적용 룰 버전: {report.ruleVersion ?? '미지정'}
            </p>
            <div className="card-grid">
              <MetricCard label="참여자 수" value={num(report.kpis.participant_count)} />
              <MetricCard label="완료 검증" value={num(report.kpis.completions_verified)} />
              <MetricCard label="노쇼율" value={pct(report.kpis.no_show_rate)} />
              <MetricCard label="지급 성공률" value={pct(report.kpis.payout_success_rate)} />
              <MetricCard label="예산 집행률" value={pct(report.kpis.budget_execution_rate)} />
            </div>
          </Panel>

          <Panel title="예산 (지원금 / 구인자 부담 분리)">
            <div className="card-grid">
              <MetricCard label="집행액" value={krw(report.budget.executed)} />
              <MetricCard label="기관 지원금" value={krw(report.budget.supportAmount)} />
              <MetricCard label="구인자 부담" value={krw(report.budget.employerAmount)} />
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
