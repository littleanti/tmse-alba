/**
 * 리포트 CSV/PDF 직렬화 순수 함수 (03_IMPL §M8.7).
 *
 * 외부 의존성(csv-stringify/@react-pdf/renderer) 대신 경량 자체 구현으로 우회한다
 * (00_BUILD_CONTEXT §4 외부 의존성 Mock, §6 검증바: 무거운 설치 회피). 양식은
 * DefaultTemplate 하나이며 report_template_id 로 추후 교체 가능(이슈 #3 우회).
 *
 * CSV: UTF-8 BOM 부착(엑셀 한글 깨짐 방지) + RFC4180 인용.
 * PDF: 표 텍스트를 담은 최소 유효 PDF(단일 페이지, 내장 Helvetica). 한글은
 *      WinAnsi 코어폰트 한계로 라벨을 영문 키로 두고 값은 숫자/ASCII 로 표기한다.
 */

import type { MonthlyReport } from './report';

const BOM = '﻿';

/** 리포트 → 표 행(헤더 제외). JSON/CSV/PDF 공통 행 정의(세 출력 일치 보장). */
export function reportRows(r: MonthlyReport): Array<[string, string]> {
  const periodLabel =
    r.period.type === 'monthly'
      ? `${r.period.year}-${String(r.period.month).padStart(2, '0')}`
      : `${r.period.year}-Q${r.period.quarter}`;
  return [
    ['report_id', r.reportId],
    ['program_id', r.program.id],
    ['program_name', r.program.name],
    ['period_type', r.period.type],
    ['period', periodLabel],
    ['participant_count', String(r.kpis.participant_count)],
    ['completions_verified', String(r.kpis.completions_verified)],
    ['no_show_rate', String(r.kpis.no_show_rate)],
    ['payout_success_rate', String(r.kpis.payout_success_rate)],
    ['budget_execution_rate', String(r.kpis.budget_execution_rate)],
    ['budget_executed', String(r.budget.executed)],
    ['support_amount', String(r.budget.supportAmount)],
    ['employer_amount', String(r.budget.employerAmount)],
    ['rule_version', r.ruleVersion ?? ''],
    ['generated_at', r.generatedAt],
  ];
}

function csvCell(v: string): string {
  if (/[",\n\r]/.test(v)) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

/** 리포트 → CSV 문자열(BOM + header + 행들). */
export function reportToCsv(r: MonthlyReport): string {
  const rows = reportRows(r);
  const lines = ['metric,value', ...rows.map(([k, v]) => `${csvCell(k)},${csvCell(v)}`)];
  return BOM + lines.join('\r\n') + '\r\n';
}

/** 리포트 → CSV Buffer(UTF-8). */
export function reportToCsvBuffer(r: MonthlyReport): Buffer {
  return Buffer.from(reportToCsv(r), 'utf-8');
}

function escapePdfText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * 리포트 → 최소 유효 PDF Buffer.
 * 단일 페이지, Helvetica, 표 행을 한 줄씩 배치. 외부 라이브러리 없이 PDF 구조를 직접 작성한다.
 */
export function reportToPdfBuffer(r: MonthlyReport): Buffer {
  const rows = reportRows(r);
  const lineHeight = 18;
  let y = 780;

  const drawn: string[] = [];
  drawn.push('BT', '/F1 16 Tf', `1 0 0 1 50 ${y} Tm`, `(Monthly Report) Tj`, 'ET');
  y -= lineHeight * 2;
  for (const [k, v] of rows) {
    const text = escapePdfText(`${k}: ${v}`);
    drawn.push('BT', '/F1 11 Tf', `1 0 0 1 50 ${y} Tm`, `(${text}) Tj`, 'ET');
    y -= lineHeight;
  }
  const content = drawn.join('\n');
  const contentBytes = Buffer.from(content, 'latin1');

  // PDF 오브젝트 5개(catalog/pages/page/content/font) 직접 조립 + xref.
  const objects: string[] = [];
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  objects.push(
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ' +
      '/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
  );
  objects.push(`<< /Length ${contentBytes.length} >>\nstream\n${content}\nendstream`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xrefOffset}\n%%EOF`;

  return Buffer.from(pdf, 'latin1');
}
