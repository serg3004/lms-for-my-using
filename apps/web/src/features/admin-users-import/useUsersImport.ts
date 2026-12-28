import { useState } from 'react';

import { ApiClientError, apiRequest } from '../../shared/apiClient.js';
import type { UserFieldView } from '../../shared/api/userFields.js';
import { checkRowsLocally, importLimits, pasteTable, readWorkbook, parseCsv, serverProblem, tableToRows, toApiRow, type FileFailure, type ImportColumn, type ImportProblem, type ImportRow, type Table } from './importFile.js';

export type RowStatus = 'ok' | 'bad' | 'created';
/** Stage 28.9: what does not stop a row but leaves the person without position courses. */
type ImportNote = 'position_unknown' | 'position_without_department';
export type ImportRowState = ImportRow & { status: RowStatus; invitationDelivered?: boolean; userId?: string; note?: ImportNote };
export type ImportPhase = 'empty' | 'parsed' | 'checking' | 'checked' | 'creating' | 'done';
export type ImportFailure = FileFailure | 'checkFailed' | 'createFailed' | 'forbidden';

type ServerReport = { rows: Array<{ index: number; status: string; errors: string[]; invitationDelivered?: boolean; userId?: string; note?: ImportNote }> };

/** Puts the server answer on each row of the part that was sent: the problems it found, or «created». */
function applyReport(part: ImportRowState[], report: ServerReport) {
  for (const entry of report.rows) {
    const row = part[entry.index];
    if (!row) continue;
    if (entry.note) row.note = entry.note;
    if (entry.errors.length > 0) {
      row.status = 'bad';
      row.problems = [...row.problems, ...entry.errors.map((message): ImportProblem => serverProblem(message))];
    } else if (entry.status === 'created') {
      row.status = 'created';
      if (entry.userId) row.userId = entry.userId;
      if (entry.invitationDelivered !== undefined) row.invitationDelivered = entry.invitationDelivered;
    }
  }
}

/** PR 492: the import flow: read the file, check it by the server without saving, create in parts of 100 rows. */
export function useUsersImport(organizationId: string, fieldNames: (column: ImportColumn) => string, customFields: UserFieldView[] = []) {
  const [phase, setPhase] = useState<ImportPhase>('empty');
  const [rows, setRows] = useState<ImportRowState[]>([]);
  const [failure, setFailure] = useState<ImportFailure | null>(null);
  const [fileName, setFileName] = useState('');

  /** Shows what was read from a file or from pasted lines: the rows with their own problems, or why nothing could be read. */
  function show(parsed: ReturnType<typeof tableToRows>) {
    if ('failure' in parsed) { setFailure(parsed.failure); return; }
    setRows(checkRowsLocally(parsed.rows, fieldNames).map((row) => ({ ...row, status: row.problems.length > 0 ? 'bad' : 'ok' })));
    setPhase('parsed');
  }

  /** Stage 28.4: the lines typed or pasted into the window or the page. */
  function readText(text: string, lastColumn: 'department' | 'position') {
    setFailure(null); setRows([]); setPhase('empty'); setFileName('');
    if (text.trim()) show(tableToRows(pasteTable(text, lastColumn), customFields));
  }

  async function readFile(file: File) {
    setFailure(null); setRows([]); setPhase('empty'); setFileName(file.name);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) return setFailure('fileWrongType');
    if (file.size > importLimits.maxFileBytes) return setFailure('fileTooBig');
    let table: Table;
    try {
      table = lower.endsWith('.csv') ? { rows: parseCsv(await file.text()), formulaCells: new Set() } : await readWorkbook(await file.arrayBuffer());
    } catch {
      return setFailure('fileUnreadable');
    }
    show(tableToRows(table, customFields));
  }

  /** Sends the rows that are still fine, one part after another, and applies the server answer to each row. */
  async function run(mode: 'validateOnly' | 'create') {
    setFailure(null);
    setPhase(mode === 'create' ? 'creating' : 'checking');
    const next = rows.map((row) => ({ ...row }));
    const candidates = next.filter((row) => row.status === 'ok');
    try {
      for (let start = 0; start < candidates.length; start += importLimits.batchSize) {
        const part = candidates.slice(start, start + importLimits.batchSize);
        const report = await apiRequest<ServerReport>('/users/import', { method: 'POST', body: JSON.stringify({ organizationId, mode, users: part.map(toApiRow) }) });
        applyReport(part, report);
      }
      setRows(next);
      setPhase(mode === 'create' ? 'done' : 'checked');
    } catch (error) {
      setRows(next);
      setPhase(mode === 'create' ? 'checked' : 'parsed');
      setFailure(error instanceof ApiClientError && error.status === 403 ? 'forbidden' : mode === 'create' ? 'createFailed' : 'checkFailed');
    }
  }

  return { phase, rows, failure, fileName, readFile, readText, check: () => run('validateOnly'), create: () => run('create') };
}
