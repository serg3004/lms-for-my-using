import type { ReportFile } from '../../shared/api/reportLibrary.js';
import { downloadCsvFile, downloadXlsxFile } from '../../shared/downloadCsv.js';

/** Hands the rows of a made report to the browser as a CSV or an Excel file. */
export async function saveReportFile(file: ReportFile, format: 'csv' | 'xlsx'): Promise<void> {
  if (format === 'csv') downloadCsvFile(file.filename, file.csv);
  else await downloadXlsxFile(file.filename, file.rows, file.sheetName, { styled: true });
}
