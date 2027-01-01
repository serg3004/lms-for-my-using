import { descriptionText } from '@lms/shared/checklist-description';
import { feedbackRows, isCustomFeedback, defaultFeedbackLayout } from '@lms/shared/checklist-feedback';
import { checklistLabel } from '@lms/shared/checklist-numbering';

import { aggregateReportScores } from './checklist-session-report.js';
import { name, observationTime, type Score, type SummarySheet, type VisibleReport } from './checklist-session-summary-sheet.js';

// One block of the summary: the observations of one employee on the same version of the sheet, side by side.

const overallScore = (report: VisibleReport): Score => (report.summary.scored
  ? { score: report.summary.totalScore, maxScore: report.summary.maxScore, percentage: report.summary.percentage } : null);

function writeHeading(sheet: SummarySheet, observations: VisibleReport[]) {
  const { label, columns } = sheet;
  const first = observations[0]!;
  sheet.append([]);
  const titleRow = sheet.append([label.title]);
  sheet.merge(titleRow, 1, columns);
  sheet.layout.headerRows.push(titleRow);
  for (const [caption, value] of [
    [label.sheet, descriptionText(first.checklist.title)],
    [label.actual, sheet.period(observations.flatMap((report) => [report.header.startedAt, report.header.completedAt]))],
    [label.planned, sheet.period(observations.flatMap((report) => [report.header.scheduledStart, report.header.scheduledEnd]))],
    [label.employee, name(first.header.learner)],
    [label.observer, [...new Set(observations.map((report) => name(report.header.observer)))].join('; ')],
  ]) {
    const row = sheet.append([caption!, value!]);
    sheet.merge(row, 2, columns);
  }
  sheet.append([]);
  const aggregate = aggregateReportScores(observations.map(overallScore));
  const overall = first.pointsVisible === false ? sheet.percent(aggregate.percentage) : sheet.scored(aggregate.score, aggregate.maxScore, aggregate.percentage);
  const header = sheet.append([label.overall, overall, '',
    ...observations.map((report, index) => `${label.observation} ${index + 1}, ${sheet.formatDate(observationTime(report), report.header.timezone)}`)]);
  sheet.merge(header, 2, 3);
  sheet.layout.headerRows.push(header);
}

function writeInformation(sheet: SummarySheet, observations: VisibleReport[]) {
  const { label } = sheet;
  const first = observations[0]!;
  sheet.section(label.information);
  sheet.detail(label.department, observations.map((report) => report.header.learner.department?.name ?? '—'));
  sheet.detail(label.observer, observations.map((report) => name(report.header.observer)));
  sheet.detail(label.observerDepartment, observations.map((report) => report.header.observer.department?.name ?? '—'));
  sheet.detail(label.evaluated, observations.map((report) => sheet.formatDate(report.header.completedAt ?? report.header.startedAt, report.header.timezone)));
  sheet.detail(label.composition, observations.map((report) => name(report.header.learner)));
  if (!first.generalInfo.length) return;
  sheet.section(label.general);
  for (const field of first.generalInfo) sheet.detail(field.label, observations.map((report) => descriptionText(report.generalInfo.find(({ id }) => id === field.id)?.value ?? '—')));
}

/** What the observer said about one criterion: skipped or unanswered, the level and the comment. */
function criterionNote(sheet: SummarySheet, report: VisibleReport, criterionId: string) {
  const row = report.criteria.find(({ id }) => id === criterionId)!;
  const state = row.state === 'skipped' ? sheet.label.skipped : row.state === 'unanswered' ? sheet.label.unanswered : '';
  return [state, row.levelLabel, descriptionText(row.comment ?? '')].filter(Boolean).join('\n');
}

function criterionScore(report: VisibleReport, criterionId: string): Score {
  const row = report.criteria.find(({ id }) => id === criterionId);
  return row && row.score !== null && row.maxScore !== null ? { score: row.score, maxScore: row.maxScore } : null;
}

function writeResults(sheet: SummarySheet, observations: VisibleReport[]) {
  const first = observations[0]!;
  const showPoints = first.pointsVisible !== false;
  const header = (caption: string, values: Score[]) => sheet.layout.headerRows.push(sheet.scoreRow(caption, values, showPoints));
  header(sheet.label.results, observations.map(overallScore));
  let previousGroup: string | null | undefined;
  for (const criterion of first.criteria) {
    if (criterion.groupId !== previousGroup) {
      previousGroup = criterion.groupId;
      const group = first.groups.find(({ id }) => id === criterion.groupId);
      if (group) header(checklistLabel(group.title, group.number), observations.map((report) => (report.summary.scoringMode === 'none' ? null : report.groups.find(({ id }) => id === group.id) ?? null)));
    }
    sheet.scoreRow(
      checklistLabel(criterion.text, criterion.number),
      observations.map((report) => criterionScore(report, criterion.id)),
      showPoints,
      observations.map((report) => criterionNote(sheet, report, criterion.id)),
    );
  }
}

/** The feedback of one observation under its title, whether its sheet had its own fields or the classic three. */
function projectFeedback(sheet: SummarySheet, report: VisibleReport) {
  const { label } = sheet;
  const form = report.feedbackForm ?? { layout: defaultFeedbackLayout(false), answerSets: {} };
  const answers = report.feedbackForm?.answers ?? { strengths: report.feedback?.strengths ?? '', developmentAreas: report.feedback?.developmentAreas ?? '', nextSteps: report.feedback?.comment ?? '' };
  const rows = feedbackRows(form, answers, { strengths: label.strengths, developmentAreas: label.development, nextSteps: label.comment });
  return { title: form.layout.title || label.feedback, rows: rows.map((row) => (row.kind === 'field' ? { ...row, value: descriptionText(row.value) } : row)) };
}

type Projected = ReturnType<typeof projectFeedback>;
const rowKey = (row: Projected['rows'][number]) => JSON.stringify([row.id, row.title, row.path]);

function writeFeedbackGroup(sheet: SummarySheet, projected: Projected[], title: string) {
  sheet.section(title);
  const unique = new Map(projected.filter((value) => value.title === title).flatMap((value) => value.rows).map((row) => [rowKey(row), row]));
  for (const [key, row] of unique) {
    if (row.kind === 'section') sheet.section(row.title);
    else sheet.detail('  '.repeat(row.depth) + row.title, projected.map((value) => (value.title === title ? value.rows.find((candidate) => rowKey(candidate) === key)?.value || '—' : '—')));
  }
}

function writeFeedback(sheet: SummarySheet, observations: VisibleReport[]) {
  const { label } = sheet;
  if (observations.some((report) => report.feedbackForm && isCustomFeedback(report.feedbackForm.layout))) {
    const projected = observations.map((report) => projectFeedback(sheet, report));
    for (const title of new Set(projected.map((value) => value.title))) writeFeedbackGroup(sheet, projected, title);
  } else if (observations.some((report) => report.feedback)) {
    sheet.section(label.feedback);
    sheet.detail(label.strengths, observations.map((report) => descriptionText(report.feedback?.strengths ?? '—')));
    sheet.detail(label.development, observations.map((report) => descriptionText(report.feedback?.developmentAreas ?? '—')));
    sheet.detail(label.comment, observations.map((report) => descriptionText(report.feedback?.comment ?? '—')));
  }
}

const isDescribed = (criterion: VisibleReport['criteria'][number]) => Boolean(criterion.description || criterion.levelDescription);

function writeDescriptions(sheet: SummarySheet, observations: VisibleReport[]) {
  if (!observations.some((report) => report.checklist.description || report.criteria.some(isDescribed))) return;
  sheet.section({ ru: 'Описание', en: 'Description', kk: 'Сипаттама', zh: '描述' }[sheet.locale]);
  if (observations.some((report) => report.checklist.description)) sheet.detail(sheet.label.sheet, observations.map((report) => descriptionText(report.checklist.description ?? '')));
  const described = new Map(observations.flatMap((report) => report.criteria.filter(isDescribed)).map((criterion) => [criterion.id, criterion]));
  for (const criterion of described.values()) {
    sheet.detail(checklistLabel(criterion.text, criterion.number), observations.map((report) => {
      const row = report.criteria.find((candidate) => candidate.id === criterion.id);
      return [row?.description, row?.levelDescription].filter(Boolean).map((value) => descriptionText(value!)).join('\n');
    }));
  }
}

export function writeBlock(sheet: SummarySheet, observations: VisibleReport[]) {
  if (sheet.rows.length) { sheet.append([]); sheet.append([]); }
  sheet.columns = 3 + observations.length;
  while (sheet.layout.columnWidths.length < sheet.columns) sheet.layout.columnWidths.push(16);
  writeHeading(sheet, observations);
  writeInformation(sheet, observations);
  writeResults(sheet, observations);
  writeFeedback(sheet, observations);
  writeDescriptions(sheet, observations);
}
