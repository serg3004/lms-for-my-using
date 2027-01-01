import { checklistLabel } from '@lms/shared/checklist-numbering';
import { feedbackRows, isCustomFeedback } from '@lms/shared/checklist-feedback';

import { CONTENT_WIDTH, MUTED, PAGE, type ReportCanvas } from './checklist-report-pdf-canvas.js';
import type { PdfSourceReport } from './checklist-session-report-pdf-export.js';

// The written parts after the table: descriptions and the observer's feedback.

type Visible = Extract<PdfSourceReport, { visible: true }>;
type FeedbackForm = NonNullable<Visible['feedbackForm']>;

export function paintDescriptions(canvas: ReportCanvas) {
  const { report } = canvas;
  if (!report.visible) return;
  const descriptions = [
    ...(report.checklist.description ? [{ title: report.checklist.title, value: report.checklist.description }] : []),
    ...report.criteria.flatMap((criterion) => [criterion.description, criterion.levelDescription].filter((value): value is string => !!value).map((value) => ({ title: checklistLabel(criterion.text, criterion.number, report.checklist.showNumbering), value }))),
  ];
  if (!descriptions.length) return;
  canvas.section({ ru: 'Описание', en: 'Description', kk: 'Сипаттама', zh: '描述' }[canvas.options.locale]);
  for (const description of descriptions) { canvas.paragraph(description.title, { rich: true, weight: 700, size: 10 }); canvas.richParagraph(description.value); }
}

/** The sheet's own feedback fields and sections (PR 405). */
function paintCustomFeedback(canvas: ReportCanvas, form: FeedbackForm) {
  const rows = feedbackRows(form, form.answers, canvas.labels);
  if (!rows.some((row) => row.kind === 'field' && row.value)) return;
  canvas.section(form.layout.title || canvas.labels.feedback);
  for (const row of rows) {
    canvas.ensureSpace(24);
    const indent = row.depth * 10;
    if (row.kind === 'section') canvas.paragraph(row.title, { rich: true, weight: 700, size: 10 }, PAGE.margin + indent, CONTENT_WIDTH - indent);
    else {
      canvas.paragraph(row.title, { rich: true, weight: 700, size: 9, color: MUTED }, PAGE.margin + indent, CONTENT_WIDTH - indent);
      canvas.paragraph(row.value || '—', { rich: true, size: 10 }, PAGE.margin + indent, CONTENT_WIDTH - indent);
    }
  }
}

/** The classic three texts, each with its recording. */
function paintClassicFeedback(canvas: ReportCanvas, report: Visible) {
  if (!report.feedback) return;
  const { labels } = canvas;
  const { strengths, developmentAreas, comment } = report.feedback;
  const voice = report.feedbackVoice;
  const blocks: Array<[string, string | null, { seconds: number } | null]> = [
    [labels.strengths, strengths, voice?.strengths ?? null], [labels.developmentAreas, developmentAreas, voice?.developmentAreas ?? null], [labels.nextSteps, comment, voice?.nextSteps ?? null],
  ];
  if (blocks.every(([, value, recording]) => !value && !recording)) return;
  canvas.section(labels.feedback);
  for (const [label, value, recording] of blocks) {
    if (!value && !recording) continue;
    canvas.ensureSpace(24);
    canvas.text(label, PAGE.margin, CONTENT_WIDTH, { weight: 700, size: 9, color: MUTED });
    canvas.y += 13;
    if (value) canvas.paragraph(value, { rich: true, size: 10 });
    if (recording) canvas.paragraph(labels.voice(recording.seconds, false), { size: 9, color: MUTED });
  }
}

export function paintFeedback(canvas: ReportCanvas) {
  const { report } = canvas;
  if (!report.visible) return;
  const form = report.feedbackForm;
  if (form && isCustomFeedback(form.layout)) paintCustomFeedback(canvas, form);
  else paintClassicFeedback(canvas, report);
}
