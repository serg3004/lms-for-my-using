import PDFDocument from 'pdfkit';

import { PdfFontBook } from '../checklists/public.js';
import type { AttemptReport } from './assessment-attempt-report.service.js';
import type { ReportQuestion, ReportValue } from './assessment-attempt-report.js';
import { LABELS, type AttemptReportLocale, type Labels } from './assessment-attempt-report-labels.js';

export type { AttemptReportLocale };

const MARGIN = 40;
const WIDTH = 595.28 - MARGIN * 2;
const BOTTOM = 841.89 - 52;
const INK = '#172234';
const MUTED = '#5b6678';
const GOOD = '#157a3c';
const BAD = '#b42318';
const WARN = '#a15c07';
const LINE = '#cbd5e1';

/** Stage 28.11: returns to the page during the test, only for a test that records them. */
function leaveFacts(leaves: AttemptReport['attempt']['leaves'], labels: Labels): [string, string][] {
  return leaves ? [[labels.leaves, `${leaves.count} · ${labels.minutes(Math.floor(leaves.seconds / 60), leaves.seconds % 60)}`]] : [];
}

export function renderAttemptReportPdf(report: AttemptReport, locale: AttemptReportLocale): Promise<Buffer> {
  const labels = LABELS[locale];
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: MARGIN, bufferPages: true, info: { Title: `${labels.title}: ${report.assessment.title}`, Author: 'LMS', Subject: labels.title } });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      draw(doc, report, labels, locale);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

type Pdf = InstanceType<typeof PDFDocument>;
type TextOptions = { size: number; x?: number; width?: number; weight?: 400 | 700; color?: string; align?: 'left' | 'right' };
type Question = AttemptReport['questions'][number];

/** The page being filled: where the next line goes, and when a new page starts. */
class Sheet {
  y = MARGIN;
  readonly fonts: PdfFontBook;

  constructor(private readonly doc: Pdf) {
    this.fonts = new PdfFontBook(doc);
  }

  /** Writes at the current line and answers how tall it is; the caller moves on. */
  text(value: string, options: TextOptions) {
    const width = options.width ?? WIDTH;
    const box = { size: options.size, width, weight: options.weight ?? 400 };
    this.fonts.write(value, { ...box, color: options.color ?? INK, x: options.x ?? MARGIN, y: this.y, ...(options.align ? { align: options.align } : {}) });
    return this.fonts.height(value, box);
  }

  need(height: number) {
    if (this.y + height > BOTTOM) {
      this.doc.addPage();
      this.y = MARGIN;
    }
  }

  rule() {
    this.doc.moveTo(MARGIN, this.y).lineTo(MARGIN + WIDTH, this.y).strokeColor(LINE).lineWidth(0.5).stroke();
  }
}

const localeTag = (locale: AttemptReportLocale) => locale === 'zh' ? 'zh-CN' : locale;

function show(value: ReportValue, labels: Labels) {
  if (value === null || value === '') return labels.none;
  return typeof value === 'boolean' ? (value ? labels.yes : labels.no) : value;
}

function summaryFacts(report: AttemptReport, labels: Labels, locale: AttemptReportLocale): [string, string][] {
  const { attempt } = report;
  const date = (value: Date | null) => value ? new Intl.DateTimeFormat(localeTag(locale), { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' }).format(value) : labels.none;
  const duration = attempt.durationSeconds === null ? labels.none : labels.minutes(Math.floor(attempt.durationSeconds / 60), attempt.durationSeconds % 60);
  const status = attempt.status === 'pending_review' ? labels.review : attempt.passed ? labels.passed : labels.failed;
  return [
    [labels.employee, report.employee.name || report.employee.email], [labels.department, report.employee.department ?? labels.none],
    [labels.test, report.assessment.title], [labels.date, date(attempt.completedAt ?? attempt.startedAt)],
    ['№', labels.attempt(attempt.number, attempt.of)], [labels.status, status],
    [labels.percent, `${attempt.percentage}%`], [labels.passing, `${attempt.passingScore}%`],
    [labels.score, `${attempt.score} / ${attempt.maxScore}`], [labels.time, duration], ...leaveFacts(attempt.leaves, labels),
  ];
}

/** The facts stand in two columns, the name in grey and the value in bold. */
function drawFacts(sheet: Sheet, facts: [string, string][]) {
  const { fonts } = sheet;
  const columnWidth = WIDTH / 2 - 8;
  for (let index = 0; index < facts.length; index += 2) {
    const pair = facts.slice(index, index + 2);
    const height = Math.max(...pair.map(([name, value]) => fonts.height(`${name}: ${value}`, { size: 10, width: columnWidth })));
    sheet.need(height + 4);
    pair.forEach(([name, value], column) => {
      const x = MARGIN + column * (columnWidth + 16);
      fonts.write(`${name}: `, { size: 10, width: columnWidth, weight: 400, color: MUTED, x, y: sheet.y });
      const prefix = fonts.inlineWidth(`${name}: `, 400, 10);
      fonts.write(value, { size: 10, width: Math.max(40, columnWidth - prefix), weight: 700, color: INK, x: x + prefix, y: sheet.y });
    });
    sheet.y += height + 4;
  }
}

function drawSummary(sheet: Sheet, report: AttemptReport, labels: Labels, locale: AttemptReportLocale) {
  const { attempt } = report;
  sheet.y += sheet.text(labels.title, { size: 18, weight: 700 }) + 4;
  sheet.y += sheet.text(report.assessment.title, { size: 12, weight: 700, color: MUTED }) + 10;
  drawFacts(sheet, summaryFacts(report, labels, locale));
  sheet.y += sheet.text(`${labels.scoring}: ${report.scoring === 'partial' ? labels.partial : labels.allOrNothing}`, { size: 9, color: MUTED }) + 4;
  sheet.y += sheet.text(labels.correct(attempt.correct, attempt.total), { size: 11, weight: 700 }) + 4;
  if (report.changedSince) sheet.y += sheet.text(labels.changed, { size: 9, color: WARN }) + 4;
  sheet.y += 4;
  sheet.rule();
  sheet.y += 10;
}

const colorOf = (status: ReportQuestion['status']) => status === 'correct' ? GOOD : status === 'incorrect' ? BAD : WARN;

function drawHeading(sheet: Sheet, question: Question, labels: Labels) {
  const { fonts } = sheet;
  const heading = `${question.number}. ${question.title}`;
  const headingBox = { size: 11, width: WIDTH - 120, weight: 700 as const };
  const firstRow = 22;
  sheet.need(fonts.height(heading, headingBox) + 18 + firstRow);
  fonts.write(heading, { ...headingBox, color: INK, x: MARGIN, y: sheet.y });
  const verdict = `${labels.questionStatus[question.status]} · ${labels.points(question.score, question.points)}`;
  fonts.write(verdict, { size: 9, width: 112, weight: 700, color: colorOf(question.status), x: MARGIN + WIDTH - 112, y: sheet.y, align: 'right' });
  sheet.y += Math.max(fonts.height(heading, headingBox), fonts.height(verdict, { size: 9, width: 112, weight: 700 })) + 2;
  sheet.y += sheet.text(labels.types[question.type] ?? question.type, { size: 8, color: MUTED }) + 4;
  if (!question.text) return;
  for (const line of fonts.wrap(question.text, 400, 9, WIDTH)) {
    sheet.need(12);
    sheet.y += sheet.text(line, { size: 9 });
  }
  sheet.y += 2;
}

function drawOptions(sheet: Sheet, options: Question['options'], labels: Labels) {
  const { fonts } = sheet;
  const optionWidth = WIDTH - 150;
  for (const option of options) {
    const label = option.text || labels.none;
    const height = fonts.height(label, { size: 9, width: optionWidth - 6 });
    sheet.need(height + 6);
    const wrong = option.selected && !option.correct;
    fonts.write(label, { size: 9, width: optionWidth - 6, weight: option.selected ? 700 : 400, color: wrong ? BAD : INK, x: MARGIN + 6, y: sheet.y });
    if (option.correct) fonts.write(labels.right, { size: 8, width: 70, weight: 700, color: GOOD, x: MARGIN + optionWidth, y: sheet.y });
    if (option.selected) fonts.write(labels.chosen, { size: 8, width: 80, weight: 700, color: option.correct ? GOOD : BAD, x: MARGIN + optionWidth + 70, y: sheet.y });
    sheet.y += height + 4;
  }
}

/** The answer of the employee next to the right one, for questions answered by rows. */
function drawRows(sheet: Sheet, rows: Question['rows'], labels: Labels) {
  const { fonts } = sheet;
  const labelled = rows.some((row) => row.label);
  const labelWidth = labelled ? 130 : 0;
  const markWidth = 14;
  const rest = (WIDTH - labelWidth - markWidth) / 2;
  sheet.need(14);
  fonts.write(labels.given, { size: 8, width: rest - 6, weight: 700, color: MUTED, x: MARGIN + labelWidth, y: sheet.y });
  fonts.write(labels.expected, { size: 8, width: rest - 6, weight: 700, color: MUTED, x: MARGIN + labelWidth + rest, y: sheet.y });
  sheet.y += 12;
  for (const row of rows) {
    const given = row.given === null || row.given === '' ? labels.noAnswer : show(row.given, labels);
    const expected = show(row.expected, labels);
    const height = Math.max(fonts.height(given, { size: 9, width: rest - 6 }), fonts.height(expected, { size: 9, width: rest - 6 }), labelled ? fonts.height(row.label ?? labels.none, { size: 9, width: labelWidth - 6 }) : 0);
    sheet.need(height + 6);
    if (labelled) fonts.write(row.label ?? labels.none, { size: 9, width: labelWidth - 6, color: INK, x: MARGIN, y: sheet.y });
    fonts.write(given, { size: 9, width: rest - 6, color: row.right === false ? BAD : row.right ? GOOD : INK, weight: 700, x: MARGIN + labelWidth, y: sheet.y });
    fonts.write(expected, { size: 9, width: rest - 6, color: INK, x: MARGIN + labelWidth + rest, y: sheet.y });
    sheet.y += height + 4;
  }
}

function drawQuestion(sheet: Sheet, question: Question, labels: Labels) {
  drawHeading(sheet, question, labels);
  if (question.options.length) drawOptions(sheet, question.options, labels);
  if (question.rows.length) drawRows(sheet, question.rows, labels);
  if (question.comment) {
    const note = `${labels.comment}: ${question.comment}`;
    sheet.need(sheet.fonts.height(note, { size: 9, width: WIDTH }) + 4);
    sheet.y += sheet.text(note, { size: 9, color: MUTED }) + 4;
  }
  sheet.y += 4;
  sheet.need(4);
  sheet.rule();
  sheet.y += 8;
}

/** The organization, the day of printing and the page number at the foot of every page. */
function drawFooters(doc: Pdf, fonts: PdfFontBook, organization: string, labels: Labels, locale: AttemptReportLocale) {
  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(range.start + index);
    // Without this pdfkit would add a page for text below the bottom margin.
    doc.page.margins.bottom = 0;
    const footerY = 841.89 - 34;
    const stamp = `${organization} · ${new Intl.DateTimeFormat(localeTag(locale), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date())}`;
    fonts.write(stamp, { size: 8, width: WIDTH - 130, color: MUTED, x: MARGIN, y: footerY });
    fonts.write(labels.page(index + 1, range.count), { size: 8, width: 120, color: MUTED, x: MARGIN + WIDTH - 120, y: footerY, align: 'right' });
  }
}

function draw(doc: Pdf, report: AttemptReport, labels: Labels, locale: AttemptReportLocale) {
  const sheet = new Sheet(doc);
  drawSummary(sheet, report, labels, locale);
  for (const question of report.questions) drawQuestion(sheet, question, labels);
  drawFooters(doc, sheet.fonts, report.organization.name, labels, locale);
}
