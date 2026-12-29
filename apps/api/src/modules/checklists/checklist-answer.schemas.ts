import { richTextSchema } from '@lms/shared/rich-text';
import { z } from 'zod';

// Plan 28.11 (9): a number answer with its limits, and a follow-up question that names the explanation field.
export const itemAnswerShape = {
  answerKind: z.enum(['mark', 'number']),
  numberMin: z.number().min(-1_000_000).max(1_000_000).nullable(),
  numberMax: z.number().min(-1_000_000).max(1_000_000).nullable(),
  unit: z.string().trim().max(20).nullable(),
  noteQuestion: z.string().trim().max(300).nullable(),
  remedialLongreadId: z.guid().nullable(),
};

export const numberLimitsInOrder = (input: { numberMin?: number | null; numberMax?: number | null }) =>
  typeof input.numberMin !== 'number' || typeof input.numberMax !== 'number' || input.numberMin <= input.numberMax;
export const NUMBER_LIMITS_ISSUE = { message: 'The lower limit is above the upper one', path: ['numberMax'] };

export const submitChecklistItemResultSchema = z
  .object({
    checked: z.boolean(),
    scaleLevel: z.number().int().min(1),
    photoUrl: z.string().trim().url().max(2000),
    numberValue: z.number().min(-1_000_000).max(1_000_000),
    comment: richTextSchema(1000),
  })
  .partial();
export type SubmitChecklistItemResultInput = z.infer<typeof submitChecklistItemResultSchema>;

export const signChecklistInstanceSchema = z.object({ signature: z.string().max(60_000), signerName: z.string().trim().min(1).max(120) }).strict();

// Plan 28.11 (6): what a sheet does with a criterion that did not pass. `null` = the task goes to the checked person.
export const taskSettingsShape = {
  taskOnFail: z.boolean(),
  taskDueDays: z.number().int().min(1).max(365),
  taskAssigneeId: z.guid().nullable(),
  // Plan 28.11 (1): the lesson given when a criterion without its own lesson did not pass.
  remedialLongreadId: z.guid().nullable(),
  remedialDueDays: z.number().int().min(1).max(365),
  remedialRecheck: z.boolean(),
};
