import { checklistLabel } from '@lms/shared/checklist-numbering';

import { BOTTOM, CONTENT_WIDTH, formatNumber, INK, MUTED, NEUTRAL_STRIPE, PAGE, TRACK, type ReportCanvas, type ReportPdfPhoto } from './checklist-report-pdf-canvas.js';
import type { PdfFontWeight } from './checklist-report-pdf-fonts.js';
import { criterionStatus, statusIcon } from './checklist-report-pdf-status.js';
import type { ChecklistSessionReport } from './checklist-session-report.js';

// The table of criteria: one row each with its score, level, comment, recordings and photo.

type Criterion = Extract<ChecklistSessionReport, { visible: true }>['criteria'][number];
type Detail = { value: string; weight: PdfFontWeight; rich: boolean };
type Thumbnail = { drawn: true; buffer: Buffer; width: number; height: number } | { drawn: false; unavailable: boolean };

/** Photos sit inside the criterion row (as in the reference), scaled to the detail column and this height. */
const THUMB_MAX_HEIGHT = 72;
const COLUMN = { stripe: PAGE.margin, text: PAGE.margin + 12, score: PAGE.margin + 262, detail: PAGE.margin + 372 };
const WIDTH = { text: 244, score: 104, detail: PAGE.margin + CONTENT_WIDTH - (PAGE.margin + 372) };

/** Decodes a criterion's photo and sizes its thumbnail; `unavailable` when it could not be read or decoded. */
function thumbnail(canvas: ReportCanvas, photo: ReportPdfPhoto | undefined, maxWidth: number): Thumbnail {
  if (!photo) return { drawn: false, unavailable: false };
  if (!photo.buffer) return { drawn: false, unavailable: true };
  try {
    const opened = (canvas.doc as unknown as { openImage(source: Buffer): { width: number; height: number } }).openImage(photo.buffer);
    const scale = Math.min(maxWidth / opened.width, THUMB_MAX_HEIGHT / opened.height, 1);
    return { drawn: true, buffer: photo.buffer, width: opened.width * scale, height: opened.height * scale };
  } catch {
    return { drawn: false, unavailable: true };
  }
}

function paintHead(canvas: ReportCanvas, withoutPoints: boolean) {
  const { labels } = canvas;
  const style = { weight: 700, size: 9, color: MUTED } as const;
  canvas.ensureSpace(24);
  canvas.text(labels.criterion, COLUMN.text, WIDTH.text, style);
  canvas.text(withoutPoints ? labels.status : labels.score, COLUMN.score, WIDTH.score, style);
  canvas.text(`${labels.level} / ${labels.comment}`, COLUMN.detail, WIDTH.detail, style);
  canvas.y += 16;
}

function scoreText(canvas: ReportCanvas, criterion: Criterion, withoutPoints: boolean) {
  const { labels } = canvas;
  if (withoutPoints) {
    if (criterion.state === 'skipped') return labels.skippedCriterion;
    return criterion.state === 'answered' ? labels.answered : labels.unanswered;
  }
  if (criterion.score === null || criterion.maxScore === null) return labels.skippedCriterion;
  return `${formatNumber(criterion.score)} / ${formatNumber(criterion.maxScore)}`;
}

/** What is written instead of the picture when the photo could not be drawn. */
function photoLine(canvas: ReportCanvas, criterion: Criterion, photo: Thumbnail | null) {
  if (!criterion.photo || photo?.drawn) return null;
  const fileLine = criterion.photo.fileName ?? '';
  return photo?.unavailable ? canvas.labels.photoUnavailable : `${canvas.labels.photoFile}: ${fileLine}`.trim();
}

function voiceParts(canvas: ReportCanvas, criterion: Criterion): Detail[] {
  const parts: Detail[] = [];
  if (criterion.voice?.answer) parts.push({ value: canvas.labels.voice(criterion.voice.answer.seconds, false), weight: 400, rich: false });
  if (criterion.voice?.reviewer) parts.push({ value: canvas.labels.voice(criterion.voice.reviewer.seconds, true), weight: 400, rich: false });
  return parts;
}

function detailParts(canvas: ReportCanvas, criterion: Criterion, photo: Thumbnail | null): Detail[] {
  const level = criterion.levelLabel ?? '';
  const line = photoLine(canvas, criterion, photo);
  const parts: Detail[] = [];
  if (level) parts.push({ value: level, weight: 700, rich: false });
  // PR 428: the comment keeps its formatting; plain legacy comments keep their line breaks.
  if (criterion.comment?.trim()) parts.push({ value: criterion.comment, weight: 400, rich: true });
  parts.push(...voiceParts(canvas, criterion));
  if (line) parts.push({ value: line, weight: 400, rich: false });
  return parts;
}

const measureDetail = (canvas: ReportCanvas, part: Detail) => canvas.measure(part.value, WIDTH.detail, { weight: part.weight, size: 9, rich: part.rich }) + 2;

/** Everything about one row that has to be known before it is placed on a page. */
function layoutRow(canvas: ReportCanvas, criterion: Criterion, photos: Map<string, ReportPdfPhoto>, withoutPoints: boolean) {
  const title = checklistLabel(criterion.text, criterion.number, canvas.report.checklist.showNumbering, '  ');
  const score = scoreText(canvas, criterion, withoutPoints);
  const photo = criterion.photo ? thumbnail(canvas, photos.get(criterion.id), WIDTH.detail) : null;
  const parts = detailParts(canvas, criterion, photo);
  const textHeight = parts.reduce((sum, part) => sum + measureDetail(canvas, part), 0);
  const detailHeight = textHeight + (photo?.drawn ? photo.height + 4 : 0);
  const height = Math.max(canvas.measure(title, WIDTH.text, { rich: true, size: 10 }), detailHeight, 16) + 12;
  return { title, score, photo, parts, height };
}

function paintRow(canvas: ReportCanvas, criterion: Criterion, row: ReturnType<typeof layoutRow>) {
  const highlight = criterion.color;
  const ink = highlight?.light.text ?? INK;
  if (highlight) canvas.doc.rect(COLUMN.stripe, canvas.y, CONTENT_WIDTH, row.height).fill(highlight.light.fill);
  canvas.doc.rect(COLUMN.stripe, canvas.y, 4, row.height).fill(highlight?.color ?? NEUTRAL_STRIPE);
  const top = canvas.y + 6;
  canvas.text(row.title, COLUMN.text, WIDTH.text, { rich: true, size: 10, color: ink }, top);
  statusIcon(canvas.doc, { x: COLUMN.score + 5, y: top + 6 }, criterionStatus(criterion), highlight?.color ?? ink);
  canvas.text(row.score, COLUMN.score + 16, WIDTH.score - 16, { weight: 700, size: 10, color: ink }, top);
  let detailY = top;
  for (const part of row.parts) {
    canvas.text(part.value, COLUMN.detail, WIDTH.detail, { weight: part.weight, size: 9, color: ink, rich: part.rich }, detailY);
    detailY += measureDetail(canvas, part);
  }
  if (row.photo?.drawn) canvas.doc.image(row.photo.buffer, COLUMN.detail, detailY + 2, { width: row.photo.width, height: row.photo.height });
  canvas.y += row.height;
  canvas.doc.moveTo(COLUMN.stripe, canvas.y).lineTo(COLUMN.stripe + CONTENT_WIDTH, canvas.y).lineWidth(0.4).strokeColor(TRACK).stroke();
}

export function paintCriteriaTable(canvas: ReportCanvas) {
  const { report } = canvas;
  if (!report.visible) return;
  canvas.section(canvas.labels.criteria);
  const withoutPoints = report.summary?.scoringMode === 'none' || report.pointsVisible === false;
  paintHead(canvas, withoutPoints);

  const photos = new Map(canvas.options.photos.map((photo) => [photo.criterionId, photo]));
  for (const criterion of report.criteria) {
    const row = layoutRow(canvas, criterion, photos, withoutPoints);
    if (canvas.y + row.height > BOTTOM) {
      canvas.doc.addPage();
      canvas.y = PAGE.margin;
      paintHead(canvas, withoutPoints);
    }
    paintRow(canvas, criterion, row);
  }
  canvas.y += 6;
}
