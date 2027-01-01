import { checklistLabel } from '@lms/shared/checklist-numbering';

import { CONTENT_WIDTH, formatNumber, INK, MUTED, NEUTRAL_STRIPE, PAGE, reportTitle, TRACK, type ReportCanvas } from './checklist-report-pdf-canvas.js';
import { statusIcon } from './checklist-report-pdf-status.js';
import type { ChecklistSessionReport } from './checklist-session-report.js';

// The top of the report: who and when, the result, the general information and the result of every group.

type Visible = Extract<ChecklistSessionReport, { visible: true }>;
type Summary = NonNullable<Visible['summary']>;

function person(value: { firstName: string; lastName: string; email: string; department: { name: string } | null }) {
  return `${value.firstName} ${value.lastName}`.trim() || value.email;
}

function headerRows(canvas: ReportCanvas): Array<[string, string]> {
  const { labels } = canvas;
  const { header } = canvas.report;
  return [
    [labels.learner, person(header.learner)],
    [labels.department, header.learner.department?.name ?? labels.empty],
    ...(header.observer ? [[labels.observer, person(header.observer)] as [string, string]] : []),
    [labels.status, labels.statuses[header.status] ?? header.status],
    ...(canvas.report.sessionId === null ? [] : [[labels.scheduled, canvas.date(header.scheduledStart)] as [string, string]]),
    [labels.started, canvas.date(header.startedAt)],
    [labels.completed, canvas.date(header.completedAt)],
    [labels.timezone, header.timezone],
  ];
}

export function paintHeader(canvas: ReportCanvas) {
  const { checklist } = canvas.report;
  canvas.text(reportTitle(canvas.report, canvas.labels).toUpperCase(), PAGE.margin, CONTENT_WIDTH, { weight: 700, size: 9, color: MUTED });
  canvas.y += 14;
  const titleHeight = canvas.measure(checklist.title, CONTENT_WIDTH, { rich: true, weight: 700, size: 20 });
  canvas.text(checklist.title, PAGE.margin, CONTENT_WIDTH, { rich: true, weight: 700, size: 20 });
  canvas.y += titleHeight + 8;

  const rows = headerRows(canvas);
  const columnWidth = CONTENT_WIDTH / 2 - 8;
  for (let index = 0; index < rows.length; index += 2) {
    const pair = rows.slice(index, index + 2);
    const heights = pair.map(([, value]) => canvas.measure(value, columnWidth - 100, { size: 10 }));
    const rowHeight = Math.max(14, ...heights) + 4;
    canvas.ensureSpace(rowHeight);
    pair.forEach(([label, value], column) => {
      const x = PAGE.margin + column * (columnWidth + 16);
      canvas.text(label, x, 96, { size: 9, color: MUTED });
      canvas.text(value, x + 100, columnWidth - 100, { size: 10 });
    });
    canvas.y += rowHeight;
  }
  canvas.y += 4;
}

function ring(canvas: ReportCanvas, centre: { x: number; y: number }, radius: number, percentage: number | null, color: string) {
  const doc = canvas.doc;
  const { x: cx, y: cy } = centre;
  doc.lineWidth(9).strokeColor(TRACK).circle(cx, cy, radius).stroke();
  if (percentage === null || percentage <= 0) return;
  doc.lineWidth(9).strokeColor(color);
  if (percentage >= 100) {
    doc.circle(cx, cy, radius).stroke();
    return;
  }
  const angle = (Math.min(percentage, 100) / 100) * Math.PI * 2;
  const endX = cx + radius * Math.sin(angle);
  const endY = cy - radius * Math.cos(angle);
  doc.path(`M ${cx} ${cy - radius} A ${radius} ${radius} 0 ${angle > Math.PI ? 1 : 0} 1 ${endX} ${endY}`).stroke();
}

/** PR 416: a sheet without points has no ring, percentage, points or verdict -- only "Completed" and the answer count. */
function paintUnscoredSummary(canvas: ReportCanvas, summary: Summary, top: number) {
  const { labels } = canvas;
  const x = PAGE.margin;
  const width = CONTENT_WIDTH;
  canvas.text(labels.finished, x, width, { weight: 700, size: 15 }, top + 4);
  canvas.text(labels.ofCriteria(summary.answeredCount, summary.criteriaCount - summary.skippedCount), x, width, { size: 11 }, top + 28);
  canvas.text(`${labels.skipped}: ${summary.skippedCount}`, x, width, { size: 10, color: MUTED }, top + 46);
  canvas.y = top + 66;
}

function verdictText(canvas: ReportCanvas, summary: Summary) {
  if (summary.scored && summary.passed === true) return canvas.labels.passed;
  if (summary.scored && summary.passed === false) return canvas.labels.notPassed;
  return canvas.labels.notScored;
}

function countsLine(canvas: ReportCanvas, summary: Summary) {
  const { labels } = canvas;
  const counts = [
    `${labels.answered}: ${summary.answeredCount}`,
    `${labels.skipped}: ${summary.skippedCount}`,
    `${labels.criteria}: ${summary.criteriaCount}`,
  ];
  if (summary.passThreshold !== null && summary.passThreshold !== undefined) counts.push(`${labels.threshold}: ${summary.passThreshold}%`);
  return counts.join('   ');
}

/** Beside the ring: points, the verdict, the answer counts and how the points were counted. */
function paintScoreFacts(canvas: ReportCanvas, summary: Summary, top: number) {
  const { labels } = canvas;
  const x = PAGE.margin + 120;
  const width = CONTENT_WIDTH - 120;
  const pointsVisible = canvas.report.visible && canvas.report.pointsVisible !== false;
  if (pointsVisible) canvas.text(`${labels.points}: ${formatNumber(summary.totalScore)} / ${formatNumber(summary.maxScore)}`, x, width, { weight: 700, size: 13 }, top + 2);
  canvas.text(verdictText(canvas, summary), x + 18, width - 18, { weight: 700, size: 11 }, top + 24);
  if (summary.scored && summary.passed !== null) statusIcon(canvas.doc, { x: x + 7, y: top + 31 }, summary.passed ? 'full' : 'zero', summary.color?.color ?? INK, 6);
  canvas.text(countsLine(canvas, summary), x, width, { size: 10, color: MUTED }, top + 46);
  canvas.text(summary.formula === 'criteria' ? labels.formula.criteria : labels.formula.snapshot, x, width, { size: 9, color: MUTED }, top + 62);
}

export function paintSummary(canvas: ReportCanvas) {
  if (!canvas.report.visible || !canvas.report.summary) return;
  const { summary } = canvas.report;
  const blockHeight = 96;
  canvas.ensureSpace(blockHeight + 10);
  const top = canvas.y + 4;
  const centre = { x: PAGE.margin + 48, y: top + 44 };
  if (summary.scoringMode === 'none') {
    paintUnscoredSummary(canvas, summary, top);
    return;
  }
  ring(canvas, centre, 36, summary.scored ? summary.percentage : null, summary.color?.color ?? NEUTRAL_STRIPE);
  const percentLabel = summary.scored && summary.percentage !== null ? `${summary.percentage}%` : '–';
  canvas.text(percentLabel, centre.x - 30, 60, { weight: 700, size: 17, align: 'center' }, centre.y - 10);
  paintScoreFacts(canvas, summary, top);
  canvas.y = top + blockHeight - 4;
}

export function paintGeneralInfo(canvas: ReportCanvas) {
  if (!canvas.report.visible) return;
  const entries = canvas.report.generalInfo.filter((entry) => entry.value);
  if (entries.length === 0) return;
  canvas.section(canvas.labels.generalInfo);
  for (const entry of entries) {
    const valueWidth = CONTENT_WIDTH - 170;
    const height = Math.max(canvas.measure(entry.value!, valueWidth, { rich: true, size: 10 }), canvas.measure(entry.label, 160, { rich: true, size: 9 })) + 4;
    canvas.ensureSpace(height);
    canvas.text(entry.label, PAGE.margin, 160, { rich: true, size: 9, color: MUTED });
    canvas.text(entry.value!, PAGE.margin + 170, valueWidth, { rich: true, size: 10 });
    canvas.y += height;
  }
}

function groupLabel(group: Visible['groups'][number], pointsVisible: boolean) {
  if (!pointsVisible) return group.percentage === null ? '–' : `${group.percentage}%`;
  const points = `${formatNumber(group.score)} / ${formatNumber(group.maxScore)}`;
  return group.percentage === null ? points : `${group.percentage}%  (${points})`;
}

export function paintGroups(canvas: ReportCanvas) {
  const { report } = canvas;
  if (!report.visible || report.groups.length === 0 || report.summary?.scoringMode === 'none') return;
  canvas.section(canvas.labels.groups);
  for (const group of report.groups) {
    const titleWidth = 250;
    const title = checklistLabel(group.title, group.number ? `${group.number}.` : '', report.checklist.showNumbering);
    const height = Math.max(22, canvas.measure(title, titleWidth, { rich: true, size: 10 }) + 6);
    canvas.ensureSpace(height + 4);
    const color = group.color?.color ?? NEUTRAL_STRIPE;
    canvas.doc.rect(PAGE.margin, canvas.y, 4, height).fill(color);
    canvas.text(title, PAGE.margin + 12, titleWidth, { rich: true, size: 10 }, canvas.y + 3);
    const barX = PAGE.margin + 275;
    const barWidth = 130;
    canvas.doc.rect(barX, canvas.y + 5, barWidth, 9).fill(TRACK);
    if (group.percentage !== null && group.percentage > 0) canvas.doc.rect(barX, canvas.y + 5, barWidth * Math.min(group.percentage, 100) / 100, 9).fill(color);
    canvas.text(groupLabel(group, report.pointsVisible !== false), barX + barWidth + 8, PAGE.margin + CONTENT_WIDTH - (barX + barWidth + 8), { size: 9, color: MUTED }, canvas.y + 4);
    canvas.y += height + 4;
  }
}
