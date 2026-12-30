import { Prisma } from '@prisma/client';

/** Plan 28.11 (9): the columns of a criterion that say how it is answered. */
export const ITEM_ANSWER_SELECT = { answerKind: true, numberMin: true, numberMax: true, unit: true, noteQuestion: true, remedialLongreadId: true } as const;

export type ItemAnswerFields = { answerKind?: string; numberMin?: number | null; numberMax?: number | null; unit?: string | null; noteQuestion?: string | null; remedialLongreadId?: string | null };

/** Templates and snapshots saved earlier have none of them and read as an ordinary mark. */
export const itemAnswerFields = (item: ItemAnswerFields) => ({
  answerKind: item.answerKind ?? 'mark', numberMin: item.numberMin ?? null, numberMax: item.numberMax ?? null,
  unit: item.unit ?? null, noteQuestion: item.noteQuestion ?? null,
  remedialLongreadId: item.remedialLongreadId ?? null,
});

type CopiedItem = ItemAnswerFields & {
  text: string; points: number; isRequired: boolean; photoRequired: boolean; weight: number | null; allowSkip: boolean;
  autoSkipUnanswered: boolean; scaleId: string | null; description: string | null; descriptionEnabled: boolean;
  noteRule: string; noteAnswers: Prisma.JsonValue | null; noteRequired: boolean;
};

/** What a copy of a criterion (a copied sheet, a copied group) takes from the original. */
export const itemCopyData = (item: CopiedItem) => ({
  text: item.text, points: item.points, isRequired: item.isRequired, photoRequired: item.photoRequired, weight: item.weight ?? undefined,
  allowSkip: item.allowSkip, autoSkipUnanswered: item.autoSkipUnanswered, scaleId: item.scaleId,
  description: item.description, descriptionEnabled: item.descriptionEnabled, noteRule: item.noteRule,
  noteAnswers: item.noteAnswers === null ? Prisma.DbNull : (item.noteAnswers as Prisma.InputJsonValue), noteRequired: item.noteRequired,
  ...itemAnswerFields(item),
});
