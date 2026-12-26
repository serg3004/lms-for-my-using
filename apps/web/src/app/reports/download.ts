import type { ReportFile, ReportFormat } from '../../shared/api/reportLibrary.js';
import { downloadBlob, downloadCsvFile, downloadXlsxFile } from '../../shared/downloadCsv.js';

/** Hands a made report to the browser: CSV and Excel are built from the rows, the PDF comes ready from the server. */
export async function saveReportFile(file: ReportFile, format: ReportFormat): Promise<void> {
  if (format === 'csv') { downloadCsvFile(file.filename, file.csv); return; }
  if (format === 'xlsx') { await downloadXlsxFile(file.filename, file.rows, file.sheetName, { styled: true }); return; }
  const bytes = Uint8Array.from(atob(file.pdf ?? ''), (char) => char.charCodeAt(0));
  downloadBlob(file.filename, new Blob([bytes], { type: 'application/pdf' }));
}
