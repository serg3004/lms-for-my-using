import { describe, expect, it } from 'vitest';

import { csvCell, formulaSafe, toCsv } from './csv';

describe('CSV export', () => {
  it('turns anything a spreadsheet could run into plain text', () => {
    for (const value of ['=1+1', ' =cmd|x', '@SUM(A1)', '+1+SUM(A1)', '-2+cmd|\' /C calc\'!A0', '\t=1', '-x']) {
      expect(formulaSafe(value)).toBe(`'${value}`);
    }
  });

  it('keeps phone numbers and negative numbers as they are', () => {
    for (const value of ['+7 (701) 123-45-67', '+7 700 111', '-5', '-2,5%', 'Анна =)']) expect(formulaSafe(value)).toBe(value);
  });

  it('quotes separators and starts the file so Excel reads every alphabet', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(toCsv([['имя', '=x']])).toBe('\uFEFFимя,\'=x\r\n');
  });
});
