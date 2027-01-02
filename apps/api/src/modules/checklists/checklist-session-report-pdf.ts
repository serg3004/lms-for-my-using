import PDFDocument from 'pdfkit';

import { CONTENT_WIDTH, MUTED, PAGE, ReportCanvas, reportTitle, type ReportPdfOptions } from './checklist-report-pdf-canvas.js';
import { paintClosing } from './checklist-report-pdf-closing.js';
import { paintCriteriaTable } from './checklist-report-pdf-criteria.js';
import { paintGeneralInfo, paintGroups, paintHeader, paintSummary } from './checklist-report-pdf-overview.js';
import { paintDescriptions, paintFeedback } from './checklist-report-pdf-texts.js';
import { PDF_LABELS } from './checklist-session-report-pdf-labels.js';
import type { PdfSourceReport } from './checklist-session-report-pdf-export.js';

export type { ReportPdfOptions, ReportPdfPhoto } from './checklist-report-pdf-canvas.js';

/**
 * PR 372: the detailed session report as a PDF. It renders the object `buildSessionReport` made --
 * it never calculates a score, a percentage or a colour itself -- so the file always agrees with the
 * screen. Status icons are drawn as vectors, not typed as glyphs, so they never depend on a font and
 * stay readable in black and white (a tick, a triangle, a cross, a dash and a dot differ by shape).
 */
export function renderSessionReportPdf(report: PdfSourceReport, options: ReportPdfOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const labels = PDF_LABELS[options.locale];
    const document = new PDFDocument({
      size: 'A4', margin: PAGE.margin, bufferPages: true, compress: options.compress ?? true,
      info: { Title: `${reportTitle(report, labels)}: ${report.checklist.title}`, Author: 'LMS', Subject: reportTitle(report, labels) },
    });
    const chunks: Buffer[] = [];
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);

    try {
      paintReport(new ReportCanvas(document, report, labels, options));
      document.end();
    } catch (error) {
      reject(error);
    }
  });
}

function paintReport(canvas: ReportCanvas) {
  paintHeader(canvas);
  if (!canvas.report.visible) {
    canvas.paragraph(canvas.labels.hidden, { size: 11, color: MUTED });
  } else {
    paintSummary(canvas);
    paintGeneralInfo(canvas);
    paintGroups(canvas);
    paintCriteriaTable(canvas);
    paintDescriptions(canvas);
    paintOmittedPhotosNote(canvas);
    paintFeedback(canvas);
    paintSignatureAndTransfers(canvas);
  }
  paintFooters(canvas);
}

function paintOmittedPhotosNote(canvas: ReportCanvas) {
  const { omittedPhotos } = canvas.options;
  if (omittedPhotos > 0) canvas.paragraph(canvas.labels.photosOmitted(omittedPhotos), { size: 9, color: MUTED });
}

/** PR 478: who handed the check to whom, in order. */
function paintSignatureAndTransfers(canvas: ReportCanvas) {
  paintClosing(canvas.report, canvas.labels, {
    section: (title) => canvas.section(title), date: (value) => canvas.date(value),
    line: (value, muted) => canvas.paragraph(value, muted ? { size: 9, color: MUTED } : { size: 10 }),
    picture: (image) => { canvas.ensureSpace(76); canvas.doc.image(image, PAGE.margin, canvas.y, { fit: [200, 70] }); canvas.y += 76; },
  });
}

function paintFooters(canvas: ReportCanvas) {
  const range = canvas.doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    canvas.doc.switchToPage(range.start + index);
    // Without this pdfkit would add a page for text below the bottom margin.
    canvas.doc.page.margins.bottom = 0;
    canvas.text(canvas.labels.page(index + 1, range.count), PAGE.margin, CONTENT_WIDTH, { size: 8, color: MUTED, align: 'right' }, PAGE.height - 30);
  }
}
