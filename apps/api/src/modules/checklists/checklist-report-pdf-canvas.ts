import { descriptionAlign, descriptionRuns, descriptionText, isRichDescription, type DescriptionRun } from '@lms/shared/checklist-description';
import type PDFDocument from 'pdfkit';

import { alignLine } from './checklist-pdf-align.js';
import { PdfFontBook, type PdfFontWeight } from './checklist-report-pdf-fonts.js';
import type { PdfLabels, PdfLocale } from './checklist-session-report-pdf-labels.js';
import type { PdfSourceReport } from './checklist-session-report-pdf-export.js';

export type ReportPdfPhoto = { criterionId: string; buffer: Buffer; mimeType: string } | { criterionId: string; buffer: null; mimeType: null };

export type ReportPdfOptions = {
  locale: PdfLocale;
  /** Photos that fit the limits, one per criterion that has a photo; `buffer: null` marks a photo that could not be read. */
  photos: ReportPdfPhoto[];
  /** Photos left out because of the size/count limits; the file says how many. */
  omittedPhotos: number;
  /** Tests switch compression off to read colours out of the content streams. */
  compress?: boolean;
  /** Tests collect every text the file prints here. */
  trace?: string[];
};

export const PAGE = { width: 595.28, height: 841.89, margin: 40 };
export const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
export const BOTTOM = PAGE.height - PAGE.margin - 8;
export const INK = '#172033';
export const MUTED = '#475569';
export const TRACK = '#E2E8F0';
export const NEUTRAL_STRIPE = '#CBD5E1';

export type TextStyle = { rich?: boolean; weight?: PdfFontWeight; size: number; color?: string; align?: 'left' | 'center' | 'right' };

export const formatNumber = (value: number) => String(Math.round(value * 100) / 100);
export const reportTitle = (report: PdfSourceReport, labels: PdfLabels) => (report.sessionId === null ? labels.titleInstance : labels.title);

/** The page being painted: the document, the current height on it and the text helpers every block uses. */
export class ReportCanvas {
  readonly fonts: PdfFontBook;
  y = PAGE.margin;

  constructor(
    readonly doc: InstanceType<typeof PDFDocument>,
    readonly report: PdfSourceReport,
    readonly labels: PdfLabels,
    readonly options: ReportPdfOptions,
  ) {
    this.fonts = new PdfFontBook(doc);
  }

  // ---- text helpers ----
  text(value: string, x: number, width: number, style: TextStyle, y = this.y) {
    this.options.trace?.push(style.rich ? descriptionText(value) : value);
    if (style.rich && isRichDescription(value)) { this.richLines(value, width, style, { x, y }); return; }
    this.fonts.write(value, { weight: style.weight, size: style.size, color: style.color ?? INK, x, y, width, align: style.align, lineGap: 2 });
  }

  measure(value: string, width: number, style: { rich?: boolean; weight?: PdfFontWeight; size: number }) {
    if (style.rich && isRichDescription(value)) return this.richLines(value, width, style);
    return this.fonts.height(value, { weight: style.weight, size: style.size, width, lineGap: 2 });
  }

  richLines(value: string, width: number, style: { rich?: boolean; weight?: PdfFontWeight; size: number; color?: string }, at?: { x: number; y: number }) {
    type Part = { text: string; width: number; size: number; weight: PdfFontWeight; run: DescriptionRun; space: boolean };
    const base = style.size * 1.35 + 2;
    const lines: Array<{ parts: Part[]; height: number; hardBreak: boolean }> = [{ parts: [], height: base, hardBreak: false }];
    let x = 0;
    for (const run of descriptionRuns(value)) {
      const size = run.size ? run.size * 0.75 : style.size, weight = (run.bold ? 700 : style.weight ?? 400) as PdfFontWeight;
      const tokens = (run.uppercase ? run.text.toUpperCase() : run.text).match(/\n|[^\S\n]+|[^\s]+/gu) ?? [];
      const draw = (text: string) => {
        const length = this.fonts.inlineWidth(text, weight, size);
        let line = lines.at(-1)!;
        if (x && x + length > width) { lines.push({ parts: [], height: base, hardBreak: false }); x = 0; line = lines.at(-1)!; }
        line.height = Math.max(line.height, size * 1.35 + 2);
        line.parts.push({ text, width: length, size, weight, run, space: /^\s+$/u.test(text) });
        x += length;
      };
      for (const token of tokens) {
        if (token === '\n') { lines.at(-1)!.hardBreak = true; lines.push({ parts: [], height: base, hardBreak: false }); x = 0; }
        else if (this.fonts.inlineWidth(token, weight, size) > width) for (const char of token) draw(char);
        else draw(token);
      }
    }
    if (at) {
      const align = descriptionAlign(value);
      let y = 0;
      lines.forEach((line, index) => {
        const placed = alignLine(align, line.parts, width, line.hardBreak || index === lines.length - 1);
        let offset = placed.start;
        line.parts.forEach((part, position) => {
          this.fonts.writeInline(part.text, { weight: part.weight, size: part.size, color: part.run.color ?? style.color ?? INK, x: at.x + offset, y: at.y + y, italic: part.run.italic, underline: part.run.underline });
          offset += placed.widths[position]!;
        });
        y += line.height;
      });
    }
    return lines.reduce((sum, line) => sum + line.height, 0);
  }

  ensureSpace(height: number) {
    if (this.y + height <= BOTTOM) return;
    this.doc.addPage();
    this.y = PAGE.margin;
  }

  paragraph(value: string, style: { rich?: boolean; weight?: PdfFontWeight; size: number; color?: string }, x = PAGE.margin, width = CONTENT_WIDTH) {
    const height = this.measure(value, width, style);
    this.ensureSpace(height);
    this.text(value, x, width, style);
    this.y += height + 4;
  }

  section(title: string) {
    const height = Math.max(20, this.measure(title, CONTENT_WIDTH, { rich: true, weight: 700, size: 13 }) + 4);
    this.ensureSpace(height + 14);
    this.y += 8;
    this.text(title, PAGE.margin, CONTENT_WIDTH, { rich: true, weight: 700, size: 13 });
    this.y += height;
    this.doc.moveTo(PAGE.margin, this.y - 4).lineTo(PAGE.margin + CONTENT_WIDTH, this.y - 4).lineWidth(0.6).strokeColor(TRACK).stroke();
  }

  date(value: Date | string | null) {
    if (!value) return this.labels.empty;
    try {
      return new Intl.DateTimeFormat(this.options.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: this.report.header.timezone }).format(new Date(value));
    } catch {
      return new Date(value).toISOString();
    }
  }

  person(person: { firstName: string; lastName: string; email: string; department: { name: string } | null }) {
    return `${person.firstName} ${person.lastName}`.trim() || person.email;
  }

  richParagraph(value: string) {
    this.options.trace?.push(descriptionText(value));
    let parts: Array<{ text: string; run: DescriptionRun; size: number; width: number }> = [], width = 0;
    const align = descriptionAlign(value);
    // `ends` is true for the last line of the paragraph and for a line closed by an explicit break (stays left when justified).
    const flush = (ends = false) => {
      const size = Math.max(12, ...parts.map((part) => part.size)), height = size * 1.35 + 3;
      this.ensureSpace(height);
      const placed = alignLine(align, parts.map((part) => ({ width: part.width, space: /^\s+$/u.test(part.text) })), CONTENT_WIDTH, ends);
      let x = PAGE.margin + placed.start;
      parts.forEach((part, index) => {
        this.fonts.writeInline(part.text, { weight: part.run.bold ? 700 : 400, size: part.size, color: part.run.color ?? INK, x, y: this.y + (size - part.size) * 0.8, italic: part.run.italic, underline: part.run.underline });
        x += placed.widths[index]!;
      });
      this.y += height; parts = []; width = 0;
    };
    for (const run of descriptionRuns(value)) {
      const size = (run.size ?? 16) * 0.75;
      const add = (text: string) => {
        const measured = this.fonts.inlineWidth(text, run.bold ? 700 : 400, size);
        if (width + measured > CONTENT_WIDTH && parts.length) flush();
        parts.push({ text, run, size, width: measured }); width += measured;
      };
      for (const token of (run.uppercase ? run.text.toUpperCase() : run.text).match(/\n|[^\S\n]+|[^\s]+/gu) ?? []) {
        if (token === '\n') { flush(true); continue; }
        if (this.fonts.inlineWidth(token, run.bold ? 700 : 400, size) > CONTENT_WIDTH) for (const character of token) add(character);
        else add(token);
      }
    }
    if (parts.length) flush(true);
    this.y += 4;
  }
}
