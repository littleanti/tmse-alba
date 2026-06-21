/**
 * 월간/분기 리포트 도메인 타입 + reportId 규칙 (03_IMPL §M8.4.4).
 * JSON/CSV/PDF 세 출력의 단일 데이터 소스다(테스트 §M8.11 "보고서 수치 = 세 출력 동일").
 */

export interface ReportKpis {
  participant_count: number;
  completions_verified: number;
  no_show_rate: number;
  payout_success_rate: number;
  budget_execution_rate: number;
}

export interface ReportBudget {
  executed: number;
  supportAmount: number;
  employerAmount: number;
}

export interface MonthlyReport {
  reportId: string;
  program: { id: string; name: string };
  period: { type: 'monthly' | 'quarterly'; year: number; month?: number; quarter?: number };
  kpis: ReportKpis;
  budget: ReportBudget;
  ruleVersion: string | null;
  generatedAt: string;
}

/** reportId 규칙: rpt_{YYYY-MM}_prog{programId} (예: rpt_2026-06_prog7). */
export function monthlyReportId(programId: string, year: number, month: number): string {
  const mm = String(month).padStart(2, '0');
  return `rpt_${year}-${mm}_prog${programId}`;
}

export function quarterlyReportId(programId: string, year: number, quarter: number): string {
  return `rpt_${year}-Q${quarter}_prog${programId}`;
}
