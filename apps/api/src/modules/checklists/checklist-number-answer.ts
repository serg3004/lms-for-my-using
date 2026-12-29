import { BadRequestException } from '@nestjs/common';

/** Plan 28.11 (9): a criterion answered with a measured number (temperature); it passes when the number is within the limits. */
export type NumberItem = { answerKind?: string | null; numberMin?: number | null; numberMax?: number | null };

export const isNumberItem = (item: NumberItem | undefined) => item?.answerKind === 'number';

export const isWithinLimits = (item: NumberItem, value: number) =>
  (item.numberMin === null || item.numberMin === undefined || value >= item.numberMin) && (item.numberMax === null || item.numberMax === undefined || value <= item.numberMax);

/** The mark of a number answer is computed here, never taken from the client. */
export function withNumberAnswer<T extends { checked?: boolean; scaleLevel?: number; numberValue?: number }>(item: NumberItem, input: T): T {
  if (!isNumberItem(item)) {
    if (input.numberValue !== undefined) throw new BadRequestException('This criterion does not take a number');
    return input;
  }
  if (input.numberValue === undefined) {
    if (input.checked !== undefined || input.scaleLevel !== undefined) throw new BadRequestException('Enter a number for this criterion');
    return input;
  }
  return { ...input, checked: isWithinLimits(item, input.numberValue), scaleLevel: undefined };
}

/** How the report words a measured number: «4,5 °C» stands where a scale answer has its label. */
export const numberLabel = (item: { answerKind?: string | null; unit?: string | null }, value: number | null | undefined) =>
  (isNumberItem(item) && typeof value === 'number' ? [value, item.unit].filter((part) => part !== null && part !== undefined && part !== '').join(' ') : null);
