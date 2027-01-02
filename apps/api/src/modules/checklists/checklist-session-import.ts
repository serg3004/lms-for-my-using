import { BadRequestException } from '@nestjs/common';
import { inflateRawSync } from 'node:zlib';
import ExcelJS from 'exceljs';
import { z } from 'zod';

export const MAX_SESSION_IMPORT_BYTES = 1024 * 1024;
export const MAX_SESSION_IMPORT_ROWS = 100;
const MAX_EXPANDED_BYTES = 8 * 1024 * 1024;
export type SessionImportFile = { originalname: string; buffer: Buffer };
export type SessionImportReason = 'invalid_email' | 'duplicate' | 'outside_scope' | 'self_observer' | 'active_assignment' | 'scope_changed';
export type SessionImportRow = { row: number; email: string; status: 'ready' | 'skipped' | 'created'; reason?: SessionImportReason; employee?: { id: string; firstName: string; lastName: string; email: string }; sessionId?: string };
export function importFileError(reason: string): never { throw new BadRequestException(`session_import.${reason}`); }

type ZipDirectory = { offset: number; end: number; count: number };
type ZipEntry = { name: string; method: number; compressed: number; expanded: number; start: number; next: number };
type SheetTally = { cells: number; rows: number };

function findZipEnd(buffer: Buffer) {
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50 && i + 22 + buffer.readUInt16LE(i + 20) === buffer.length) return i;
  }
  return -1;
}

function readZipDirectory(buffer: Buffer): ZipDirectory {
  const end = findZipEnd(buffer);
  if (end < 0 || buffer.readUInt16LE(end + 4) || buffer.readUInt16LE(end + 6)) importFileError('invalid_file');
  const count = buffer.readUInt16LE(end + 10);
  const offset = buffer.readUInt32LE(end + 16);
  if (!count || count > 128 || buffer.readUInt16LE(end + 8) !== count || offset + buffer.readUInt32LE(end + 12) !== end) importFileError('invalid_file');
  return { offset, end, count };
}

/** One record of the central directory, checked against its local header. `room` is what may still be expanded. */
function readZipEntry(buffer: Buffer, offset: number, end: number, room: number): ZipEntry {
  if (offset + 46 > end || buffer.readUInt32LE(offset) !== 0x02014b50) importFileError('invalid_file');
  const flags = buffer.readUInt16LE(offset + 8), method = buffer.readUInt16LE(offset + 10);
  const compressed = buffer.readUInt32LE(offset + 20), expanded = buffer.readUInt32LE(offset + 24);
  const local = buffer.readUInt32LE(offset + 42);
  const nameEnd = offset + 46 + buffer.readUInt16LE(offset + 28);
  const next = nameEnd + buffer.readUInt16LE(offset + 30) + buffer.readUInt16LE(offset + 32);
  const unsupported = (flags & 1) !== 0 || ![0, 8].includes(method);
  if (unsupported || next > end || local + 30 > offset || expanded > room || buffer.readUInt32LE(local) !== 0x04034b50) importFileError('invalid_file');
  const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
  if (start + compressed > offset) importFileError('invalid_file');
  return { name: buffer.subarray(offset + 46, nameEnd).toString('utf8'), method, compressed, expanded, start, next };
}

function countCell(reference: string | undefined, cells: number) {
  if (cells > MAX_SESSION_IMPORT_ROWS + 1) importFileError('rows_limit');
  if (!reference) return;
  if (!/^A[1-9]\d{0,2}$/.test(reference)) importFileError('header');
  if (Number(reference.slice(1)) > MAX_SESSION_IMPORT_ROWS + 1) importFileError('rows_limit');
}

function countRow(reference: string | undefined, rows: number) {
  const outside = !!reference && (!/^[1-9]\d{0,2}$/.test(reference) || Number(reference) > MAX_SESSION_IMPORT_ROWS + 1);
  if (rows > MAX_SESSION_IMPORT_ROWS + 1 || outside) importFileError('rows_limit');
}

/** Counts the cells and rows of one XML part; a document type or a binary zero is never accepted. */
function scanSheetXml(content: Buffer, tally: SheetTally) {
  const xml = new TextDecoder('utf-8', { fatal: true }).decode(content);
  if (xml.includes('\u0000') || /<!DOCTYPE/i.test(xml)) importFileError('invalid_file');
  const tags = /<(?:[\w]+:)?(c|row)(?=[\s>])[^>]*>/g;
  let tag: RegExpExecArray | null;
  while ((tag = tags.exec(xml))) {
    const reference = /\br\s*=\s*(["'])(.*?)\1/.exec(tag[0])?.[2];
    if (tag[1] === 'c') countCell(reference, ++tally.cells);
    else countRow(reference, ++tally.rows);
  }
}

/** Expands one entry for real and returns its actual size. */
function checkZipEntry(buffer: Buffer, entry: ZipEntry, room: number, tally: SheetTally): number {
  try {
    const data = buffer.subarray(entry.start, entry.start + entry.compressed);
    const content = entry.method === 8 ? inflateRawSync(data, { maxOutputLength: Math.max(1, room) }) : data;
    if (content.length !== entry.expanded || content.length > room) importFileError('invalid_file');
    if (entry.name.endsWith('.xml') || entry.name.endsWith('.rels')) scanSheetXml(content, tally);
    return content.length;
  } catch (error) { if (error instanceof BadRequestException) throw error; return importFileError('invalid_file'); }
}

/** Check actual inflated sizes before ExcelJS sees the workbook, including lying ZIP metadata. */
function validateWorkbookZip(buffer: Buffer) {
  const { offset: first, end, count } = readZipDirectory(buffer);
  let offset = first, total = 0;
  const tally: SheetTally = { cells: 0, rows: 0 };
  for (let index = 0; index < count; index++) {
    const entry = readZipEntry(buffer, offset, end, MAX_EXPANDED_BYTES - total);
    total += checkZipEntry(buffer, entry, MAX_EXPANDED_BYTES - total, tally);
    offset = entry.next;
  }
  if (offset !== end) importFileError('invalid_file');
}

type CsvState = { rows: string[][]; row: string[]; field: string; quoted: boolean; closed: boolean };

function endCsvField(state: CsvState) {
  state.row.push(state.field);
  state.field = '';
  state.closed = false;
  if (state.row.length > 1) importFileError('header');
}

function endCsvRow(state: CsvState) {
  endCsvField(state);
  state.rows.push(state.row);
  state.row = [];
  if (state.rows.length > MAX_SESSION_IMPORT_ROWS + 1) importFileError('rows_limit');
}

/** Both readers return true when the following character is consumed together with this one. */
function readQuotedChar(state: CsvState, char: string, next: string | undefined) {
  if (char !== '"') { state.field += char; return false; }
  if (next === '"') { state.field += '"'; return true; }
  state.quoted = false;
  state.closed = true;
  return false;
}

function readPlainChar(state: CsvState, char: string, next: string | undefined) {
  if (char === ',' || char === ';') endCsvField(state);
  else if (char === '\n' || char === '\r') { endCsvRow(state); return char === '\r' && next === '\n'; }
  else if (char === '"' && !state.field && !state.closed) state.quoted = true;
  else if (state.closed || char === '"') importFileError('invalid_file');
  else state.field += char;
  return false;
}

function csvRows(buffer: Buffer): unknown[][] {
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, ''); } catch { return importFileError('invalid_file'); }
  const state: CsvState = { rows: [], row: [], field: '', quoted: false, closed: false };
  // UTF-8 decoding cannot produce more UTF-16 code units than the input byte limit.
  for (let i = 0; i < MAX_SESSION_IMPORT_BYTES; i++) {
    if (i >= text.length) break;
    const read = state.quoted ? readQuotedChar : readPlainChar;
    if (read(state, text[i]!, text[i + 1])) i++;
    if (state.field.length > 320) importFileError('invalid_file');
  }
  if (state.quoted) importFileError('invalid_file');
  if (state.field || state.closed || state.row.length) endCsvRow(state);
  return state.rows;
}

export async function parseSessionImport(file?: SessionImportFile): Promise<SessionImportRow[]> {
  if (!file?.buffer.length) importFileError('empty');
  if (file.buffer.length > MAX_SESSION_IMPORT_BYTES) importFileError('file_limit');
  const extension = file.originalname.split('.').at(-1)?.toLowerCase();
  let rows: unknown[][];
  if (extension === 'csv') rows = csvRows(file.buffer);
  else if (extension === 'xlsx') {
    validateWorkbookZip(file.buffer);
    try {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(file.buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
      if (workbook.worksheets.length !== 1) importFileError('one_sheet');
      const sheet = workbook.worksheets[0]!;
      if (sheet.rowCount > MAX_SESSION_IMPORT_ROWS + 1) importFileError('rows_limit');
      if (sheet.columnCount !== 1) importFileError('header');
      rows = Array.from({ length: sheet.rowCount }, (_, index) => [sheet.getRow(index + 1).getCell(1).value]);
    } catch (error) { if (error instanceof BadRequestException) throw error; return importFileError('invalid_file'); }
  } else return importFileError('format');
  if (rows[0]?.length !== 1 || typeof rows[0][0] !== 'string' || rows[0][0].trim().toLowerCase() !== 'email') importFileError('header');
  if (rows.length < 2) importFileError('empty');
  if (rows.length > MAX_SESSION_IMPORT_ROWS + 1) importFileError('rows_limit');
  const seen = new Set<string>();
  return rows.slice(1).map(([cell], index) => {
    // Excel formula/hyperlink/rich-text objects are never evaluated or used as identifiers.
    const raw = typeof cell === 'string' ? cell.trim() : '';
    const tooLong = raw.length > 254;
    const email = raw.slice(0, 254).toLowerCase();
    const reason = !email || tooLong || /^[=+@\t\r-]/.test(email) || !z.string().email().safeParse(email).success
      ? 'invalid_email' : seen.has(email) ? 'duplicate' : undefined;
    if (!reason) seen.add(email);
    return { row: index + 2, email: tooLong ? email + '…' : email, status: reason ? 'skipped' : 'ready', ...(reason ? { reason } : {}) };
  });
}
