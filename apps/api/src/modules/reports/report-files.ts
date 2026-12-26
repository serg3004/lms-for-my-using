import PDFDocument from 'pdfkit';

import { PdfFontBook, serializeReportCsv } from '../checklists/public.js';
import type { ReportFormat } from './reports.schemas.js';

/** Stage 28.6: the file of a made report: CSV, an Excel book or a PDF table. */
type Rows = Array<Array<string | number>>;

const MARGIN = 32;
const SIZE = 8;
const PADDING = 3;
const A4 = { short: 595.28, long: 841.89 };
/** From this many columns the page is turned on its side. */
const WIDE_FROM = 6;

function columnWidths(rows: Rows, total: number): number[] {
  const longest = rows[0]!.map((_, index) => Math.min(40, Math.max(6, ...rows.slice(0, 200).map((row) => String(row[index] ?? '').length))));
  const sum = longest.reduce((all, length) => all + length, 0);
  return longest.map((length) => (total * length) / sum);
}

function renderTablePdf(title: string, rows: Rows): Promise<Buffer> {
  const wide = (rows[0]?.length ?? 0) >= WIDE_FROM;
  const page = { width: wide ? A4.long : A4.short, height: wide ? A4.short : A4.long };
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [page.width, page.height], margin: MARGIN, info: { Title: title, Author: 'LMS' } });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const fonts = new PdfFontBook(doc);
    const widths = columnWidths(rows, page.width - MARGIN * 2);
    const bottom = page.height - MARGIN;
    let y = MARGIN;
    const heightOf = (row: Rows[number], weight: 400 | 700) => Math.max(...row.map((cell, index) => fonts.height(String(cell), { size: SIZE, width: widths[index]! - PADDING * 2, weight }))) + PADDING * 2;
    const draw = (row: Rows[number], weight: 400 | 700) => {
      const height = heightOf(row, weight);
      let x = MARGIN;
      row.forEach((cell, index) => {
        fonts.write(String(cell), { size: SIZE, weight, color: '#172234', x: x + PADDING, y: y + PADDING, width: widths[index]! - PADDING * 2 });
        x += widths[index]!;
      });
      y += height;
      doc.moveTo(MARGIN, y).lineTo(page.width - MARGIN, y).strokeColor('#cbd5e1').lineWidth(0.5).stroke();
    };
    fonts.write(title, { size: 14, weight: 700, color: '#172234', x: MARGIN, y, width: page.width - MARGIN * 2 });
    y += fonts.height(title, { size: 14, weight: 700, width: page.width - MARGIN * 2 }) + 10;
    const [head, ...body] = rows;
    if (head) draw(head, 700);
    for (const row of body) {
      if (y + heightOf(row, 400) > bottom) {
        doc.addPage();
        y = MARGIN;
        draw(head!, 700);
      }
      draw(row, 400);
    }
    doc.end();
  });
}

async function xlsx(title: string, rows: Rows): Promise<Buffer> {
  const { default: excel } = await import('exceljs');
  const workbook = new excel.Workbook();
  const sheet = workbook.addWorksheet(title.replace(/[*?:\\/[\]]/g, ' ').slice(0, 31) || 'Report');
  sheet.addRows(rows);
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((column, index) => {
    column.width = Math.min(48, Math.max(8, ...rows.map((row) => String(row[index] ?? '').length)) + 2);
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function reportFileContent(format: ReportFormat, title: string, rows: Rows): Promise<Buffer> {
  if (format === 'pdf') return renderTablePdf(title, rows);
  if (format === 'xlsx') return xlsx(title, rows);
  return Buffer.from(serializeReportCsv(rows), 'utf8');
}
