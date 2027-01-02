import { BadRequestException } from '@nestjs/common';

export const MAX_CSV_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 10_000;
const MAX_COLUMNS = 32;
const MAX_FIELD_LENGTH = 2_048;

/** The rows read so far and the field being read. */
class CsvTable {
  readonly rows: string[][] = [];
  row: string[] = [];
  field = '';
  quoted = false;

  pushField() {
    if (this.field.length > MAX_FIELD_LENGTH) throw new BadRequestException('CSV field exceeds 2048 characters');
    this.row.push(this.field.trim()); this.field = '';
    if (this.row.length > MAX_COLUMNS) throw new BadRequestException('CSV exceeds 32 columns');
  }

  pushRow() {
    this.pushField();
    if (this.row.some(Boolean)) this.rows.push(this.row);
    this.row = [];
    if (this.rows.length > MAX_ROWS + 1) throw new BadRequestException('CSV exceeds 10000 data rows');
  }

  /** Takes one character (or a doubled quote); returns how many characters were used. */
  take(char: string, next: string | undefined): number {
    if (this.quoted) return this.takeQuoted(char, next);
    if (char === '"' && this.field.length === 0) this.quoted = true;
    else if (char === ',') this.pushField();
    else if (char === '\n') this.pushRow();
    else if (char !== '\r') this.field += char;
    return 1;
  }

  private takeQuoted(char: string, next: string | undefined): number {
    if (char === '"' && next === '"') { this.field += '"'; return 2; }
    if (char === '"') this.quoted = false;
    else this.field += char;
    return 1;
  }
}

/** RFC-4180-compatible parser with explicit resource bounds and UTF-8 validation. */
export function parseCsv(buffer: Buffer): string[][] {
  if (buffer.length > MAX_CSV_BYTES) throw new BadRequestException('CSV exceeds the 5 MiB limit');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '');
  const table = new CsvTable();
  for (let i = 0; i < text.length;) i += table.take(text[i]!, text[i + 1]);
  if (table.quoted) throw new BadRequestException('CSV contains an unterminated quoted field');
  if (table.field.length || table.row.length) table.pushRow();
  if (table.rows.length < 2) throw new BadRequestException('CSV must contain a header and at least one data row');
  return table.rows;
}

export function rowsAsObjects(rows: string[][], expected: readonly string[]): Record<string, string>[] {
  const [header, ...data] = rows;
  if (header!.length !== expected.length || header!.some((value, index) => value !== expected[index])) {
    throw new BadRequestException(`CSV header must be: ${expected.join(',')}`);
  }
  return data.map((values, index) => {
    if (values.length !== expected.length) throw new BadRequestException(`Row ${index + 2} has an invalid column count`);
    return Object.fromEntries(expected.map((key, column) => [key, values[column] ?? '']));
  });
}
