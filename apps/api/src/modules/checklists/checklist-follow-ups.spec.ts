import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service.js';
import { createChecklistItemSchema, signChecklistInstanceSchema, updateChecklistItemSchema } from './checklists.schemas.js';
import { itemAnswerFields } from './checklist-item-fields.js';
import { isWithinLimits, numberLabel, withNumberAnswer } from './checklist-number-answer.js';
import { paintClosing, type ClosingPen } from './checklist-report-pdf-closing.js';
import { assertSessionSigned, assertSigned, reportSignature, saveSignature } from './checklist-signature.js';
import { PDF_LABELS } from './checklist-session-report-pdf-labels.js';
import type { PdfSourceReport } from './checklist-session-report-pdf-export.js';

const item = { answerKind: 'number', numberMin: 2, numberMax: 6, unit: '°C' };
const png = 'data:image/png;base64,AAAA';
type Prisma = PrismaService;

describe('number answers (plan 28.11, 9)', () => {
  it('computes the mark from the limits and ignores what the client claims', () => {
    expect(withNumberAnswer(item, { numberValue: 4, checked: false })).toMatchObject({ checked: true, numberValue: 4 });
    expect(withNumberAnswer(item, { numberValue: 7 })).toMatchObject({ checked: false });
    expect(isWithinLimits({ numberMin: null, numberMax: null }, -100)).toBe(true);
  });

  it('refuses a mark on a number criterion and a number on a mark criterion, but lets a comment through', () => {
    expect(() => withNumberAnswer(item, { checked: true })).toThrow(BadRequestException);
    expect(() => withNumberAnswer({ answerKind: 'mark' }, { numberValue: 1 })).toThrow(BadRequestException);
    const comment = { comment: 'x' } as { comment: string; checked?: boolean };
    expect(withNumberAnswer(item, comment)).toBe(comment);
  });

  it('words a measured number for the report', () => {
    expect(numberLabel(item, 4.5)).toBe('4.5 °C');
    expect(numberLabel({ answerKind: 'number' }, 0)).toBe('0');
    expect(numberLabel(item, null)).toBeNull();
    expect(numberLabel({ answerKind: 'mark' }, 1)).toBeNull();
  });

  it('keeps the settings in order and reads an old copy as an ordinary mark', () => {
    const base = { text: 'T', points: 1 };
    expect(createChecklistItemSchema.safeParse({ ...base, answerKind: 'number', numberMin: 6, numberMax: 2 }).success).toBe(false);
    expect(updateChecklistItemSchema.safeParse({ numberMin: 2, numberMax: 2 }).success).toBe(true);
    expect(itemAnswerFields({})).toEqual({ answerKind: 'mark', numberMin: null, numberMax: null, unit: null, noteQuestion: null, remedialLongreadId: null });
  });
});

describe('signature of the checked person (plan 28.11, 9)', () => {
  const instance = (row: unknown) => {
    const updateMany = jest.fn(async () => ({ count: 1 }));
    const findFirst = jest.fn(async () => row);
    return { prisma: { checklistInstance: { updateMany, findFirst } } as unknown as Prisma, updateMany, findFirst };
  };

  it('stores a small PNG only', async () => {
    const { prisma, updateMany } = instance(null);
    await saveSignature(prisma, 'i', 'o', { signature: png, signerName: 'Anna' });
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'i', organizationId: 'o' } }));
    await expect(saveSignature(prisma, 'i', 'o', { signature: 'data:image/svg+xml;base64,AAAA', signerName: 'Anna' })).rejects.toThrow(BadRequestException);
    expect(signChecklistInstanceSchema.safeParse({ signature: png, signerName: '  ' }).success).toBe(false);
  });

  it('asks for it only where the sheet requires one', async () => {
    const { prisma, findFirst } = instance(null);
    await assertSigned(prisma, 'i', 'o', false);
    expect(findFirst).not.toHaveBeenCalled();
    await expect(assertSigned(prisma, 'i', 'o', true)).rejects.toThrow(ConflictException);
    await expect(assertSigned(instance({ id: 'i' }).prisma, 'i', 'o', true)).resolves.toBeUndefined();
  });

  it('reads the rule of a session from the frozen copy of the sheet', async () => {
    const required = { templateSnapshot: { checklist: { signatureRequired: true } } };
    await expect(assertSessionSigned(instance({ ...required, signature: null }).prisma, 'i', 'o')).rejects.toThrow(ConflictException);
    await expect(assertSessionSigned(instance({ ...required, signature: png }).prisma, 'i', 'o')).resolves.toBeUndefined();
    await expect(assertSessionSigned(instance({ templateSnapshot: null, signature: null }).prisma, 'i', 'o')).resolves.toBeUndefined();
  });

  it('draws the signature and the hand-overs at the end of the PDF', () => {
    const lines: string[] = [];
    const pen: ClosingPen = { section: (title) => lines.push(title), line: (value) => lines.push(value), date: () => 'today', picture: jest.fn(() => { throw new Error('damaged'); }) };
    expect(reportSignature({ signature: null })).toBeNull();
    const report = { visible: true, signature: reportSignature({ signature: png, signerName: 'Anna' }), transfers: [{ id: 't', at: new Date(), note: 'n', from: 'A', to: null }] } as unknown as PdfSourceReport;
    paintClosing(report, PDF_LABELS.en, pen);
    expect(pen.picture).toHaveBeenCalled();
    expect(lines).toEqual(['Signature of the checked person', 'Anna, today', 'Hand-over history', 'today: A → Employee', 'Note: n']);
  });
});
