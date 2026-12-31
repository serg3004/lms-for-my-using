/**
 * A text made harmless when a spreadsheet would read it as a formula. A phone number or a negative number stays as it
 * is: after the sign there is nothing a formula could call.
 */
export function formulaSafe(value: string): string {
  const text = value.trimStart();
  const signed = /^[+-]/.test(text) && !/^[+-][\d\s().,%-]*$/.test(text);
  return /^[=@]/.test(text) || /^[\t\r\n]/.test(value) || signed ? `'${value}` : value;
}

/** A cell of an exported CSV: quoted when needed, and made harmless when a spreadsheet would read it as a formula. */
export function csvCell(value: string): string {
  const safe = formulaSafe(value);
  return /[",;\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A whole CSV file; the leading mark lets Excel read Cyrillic and Chinese text. */
export function toCsv(rows: string[][]): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
