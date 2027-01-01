import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { exportLocale, MAX_EXPORT_ROWS } from './checklist-report-csv.js';
import type { ChecklistSessionReport } from './checklist-session-report.js';
import { writeBlock } from './checklist-session-summary-blocks.js';
import { observationTime, SummarySheet, type VisibleReport } from './checklist-session-summary-sheet.js';

export { SUMMARY_LABELS } from './checklist-session-summary-labels.js';
export type { SummaryLayout } from './checklist-session-summary-sheet.js';

export const MAX_SUMMARY_OBSERVATIONS = 50;

/** Only completed, open observations of one sheet, within the export limits. */
function requireSummarisable(reports: ChecklistSessionReport[]) {
  if (!reports.length || reports.length > MAX_SUMMARY_OBSERVATIONS) throw new BadRequestException('session_summary.observation_limit');
  const visible: VisibleReport[] = [];
  let inputRows = 0;
  for (const report of reports) {
    if (!report.visible) throw new ForbiddenException('session_summary.hidden');
    if (report.header.status !== 'completed') throw new BadRequestException('session_summary.completed_only');
    inputRows += report.criteria.length + report.groups.length + report.generalInfo.length;
    if (inputRows > MAX_EXPORT_ROWS) throw new BadRequestException('session_summary.row_limit');
    visible.push(report);
  }
  if (new Set(visible.map((report) => report.checklist.id)).size !== 1) throw new BadRequestException('session_summary.one_checklist');
  return visible;
}

/** What has to match for two observations to share columns. */
const shapeOf = (report: VisibleReport) => JSON.stringify({
  pointsVisible: report.pointsVisible, learner: report.header.learner.id, title: report.checklist.title, formula: report.summary.formula,
  groups: report.groups.map(({ id, title, number }) => ({ id, title, number })),
  criteria: report.criteria.map(({ id, text, number, groupId }) => ({ id, text, number, groupId })),
  generalInfo: report.generalInfo.map(({ id, label, type }) => ({ id, label, type })),
});

/** Pure presentation of server-built reports. Compatible snapshots share columns; changed sheet
 * structure and different employees get separate blocks rather than mixing unlike criteria. */
export function buildSessionSummary(reports: ChecklistSessionReport[], locale: ReturnType<typeof exportLocale>) {
  const visible = requireSummarisable(reports);
  visible.sort((a, b) => (observationTime(a)?.getTime() ?? 0) - (observationTime(b)?.getTime() ?? 0) || a.sessionId.localeCompare(b.sessionId));
  const blocks = new Map<string, VisibleReport[]>();
  for (const report of visible) {
    const shape = shapeOf(report);
    const list = blocks.get(shape) ?? [];
    list.push(report);
    blocks.set(shape, list);
  }
  const sheet = new SummarySheet(locale);
  for (const observations of blocks.values()) writeBlock(sheet, observations);
  return sheet.result(visible.map((report) => report.sessionId));
}
