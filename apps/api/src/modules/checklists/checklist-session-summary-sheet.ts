import { descriptionText } from '@lms/shared/checklist-description';
import { BadRequestException } from '@nestjs/common';

import { exportLocale, MAX_EXPORT_ROWS, type ReportCell } from './checklist-report-csv.js';
import { aggregateReportScores, type ChecklistSessionReport } from './checklist-session-report.js';
import { SUMMARY_LABELS, type SummaryLabels } from './checklist-session-summary-labels.js';

// The worksheet the session summary is written on, and how its dates and scores read.

export type VisibleReport = Extract<ChecklistSessionReport, { visible: true }>;
export type SummaryLayout = {
  sheetName: string; headerRows: number[]; columnWidths: number[]; freezeRows: number;
  merges: { startRow: number; startColumn: number; endRow: number; endColumn: number }[];
};
export type Score = { score: number; maxScore: number; percentage?: number | null } | null;

export const name = (person: { firstName: string; lastName: string }) => `${person.firstName} ${person.lastName}`.trim();
export const observationTime = (report: VisibleReport) => report.header.startedAt ?? report.header.completedAt ?? report.header.scheduledStart;

export class SummarySheet {
  readonly rows: ReportCell[][] = [];
  readonly layout: SummaryLayout = { sheetName: 'Worksheet 1', headerRows: [], columnWidths: [45, 16, 16], freezeRows: 9, merges: [] };
  readonly label: SummaryLabels;
  /** How many columns the block being written takes: the three fixed ones and one per observation. */
  columns = 3;

  constructor(readonly locale: ReturnType<typeof exportLocale>) {
    this.label = SUMMARY_LABELS[locale];
  }

  append(cells: ReportCell[]) {
    if (this.rows.length >= MAX_EXPORT_ROWS) throw new BadRequestException('session_summary.row_limit');
    this.rows.push(cells);
    return this.rows.length;
  }

  merge(row: number, startColumn: number, endColumn: number) {
    this.layout.merges.push({ startRow: row, startColumn, endRow: row, endColumn });
  }

  section(caption: string) {
    const row = this.append([descriptionText(caption)]);
    this.merge(row, 1, this.columns);
    this.layout.headerRows.push(row);
  }

  detail(caption: string, values: ReportCell[]) {
    return this.append([descriptionText(caption), '', '', ...values]);
  }

  formatDate(date: Date | null, timezone = 'UTC') {
    return date ? `${new Intl.DateTimeFormat(this.locale, { dateStyle: 'short', timeStyle: 'short', timeZone: timezone }).format(date)} (${timezone})` : '—';
  }

  period(dates: (Date | null)[]) {
    const sorted = dates.filter((date): date is Date => date !== null).sort((a, b) => a.getTime() - b.getTime());
    return sorted.length ? `${this.formatDate(sorted[0]!)} — ${this.formatDate(sorted.at(-1)!)}` : '—';
  }

  percent(value: number | null) {
    return value === null ? this.label.notScored : `${value}%`;
  }

  points(score: number, max: number) {
    return `${score} ${this.label.of} ${max}`;
  }

  scored(score: number, max: number, percentage: number | null) {
    return `${this.percent(percentage)} · ${this.points(score, max)}`;
  }

  private scoreCell(value: Score, showPoints: boolean, note: string | undefined) {
    if (!value) return note || this.label.notScored;
    const percentage = value.percentage === undefined ? aggregateReportScores([value]).percentage : value.percentage;
    const text = showPoints ? this.scored(value.score, value.maxScore, percentage) : this.percent(percentage);
    return `${text}${note ? `\n${note}` : ''}`;
  }

  /** A row with the total of all observations and then each of them, with `details` written under its score. */
  scoreRow(caption: string, values: Score[], showPoints: boolean, details?: string[]) {
    const total = aggregateReportScores(values);
    return this.append([
      descriptionText(caption), this.percent(total.percentage), showPoints ? this.points(total.score, total.maxScore) : '',
      ...values.map((value, index) => this.scoreCell(value, showPoints, details?.[index])),
    ]);
  }

  result(sessionIds: string[]) {
    const width = this.layout.columnWidths.length;
    const rows = this.rows.map((row) => Array.from({ length: width }, (_, column) => row[column] ?? ''));
    return { rows, layout: this.layout, sessionIds, rowCount: this.rows.length };
  }
}
