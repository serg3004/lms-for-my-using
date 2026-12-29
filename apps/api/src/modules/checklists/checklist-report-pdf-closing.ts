import type { PdfLabels } from './checklist-session-report-pdf-labels.js';
import type { PdfSourceReport } from './checklist-session-report-pdf-export.js';

/** What the closing blocks of the PDF need from the painter. */
export type ClosingPen = {
  section: (title: string) => void;
  line: (value: string, muted?: boolean) => void;
  date: (value: Date | string | null) => string;
  picture: (image: Buffer) => void;
};

/** The signature of the checked person (plan 28.11, 9) and the hand-over history (PR 477). */
export function paintClosing(report: PdfSourceReport, labels: PdfLabels, pen: ClosingPen) {
  const signature = report.visible ? report.signature : null;
  if (signature) {
    pen.section(labels.signature);
    // A damaged picture leaves the name and the time: the report is still a report.
    try { pen.picture(Buffer.from(signature.image.slice(signature.image.indexOf(',') + 1), 'base64')); } catch { /* no picture */ }
    pen.line(`${signature.signerName}, ${pen.date(signature.signedAt)}`);
  }
  const transfers = 'transfers' in report ? report.transfers : [];
  if (transfers.length === 0) return;
  pen.section(labels.transfers);
  for (const transfer of transfers) {
    pen.line(`${pen.date(transfer.at)}: ${transfer.from ?? labels.someone} → ${transfer.to ?? labels.someone}`);
    if (transfer.note) pen.line(`${labels.transferNote}: ${transfer.note}`, true);
  }
}
