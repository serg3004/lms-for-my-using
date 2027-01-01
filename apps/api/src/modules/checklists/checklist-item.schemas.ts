import { richTextSchema } from '@lms/shared/rich-text';
import { z } from 'zod';
import { itemAnswerShape, NUMBER_LIMITS_ISSUE, numberLimitsInOrder } from './checklist-answer.schemas.js';

// Requests about criteria, their groups and order.

// autoSkipUnanswered only makes sense for an item that's actually allowed to be skipped — an item
// that isn't skippable can't be *auto*-skipped either (PR 290 "required validation").
const requiresAllowSkipForAutoSkip = (input: { allowSkip?: boolean; autoSkipUnanswered?: boolean }) =>
  !input.autoSkipUnanswered || input.allowSkip === true;
const AUTO_SKIP_REQUIRES_ALLOW_SKIP_ISSUE = {
  message: 'autoSkipUnanswered requires allowSkip to also be true',
  path: ['autoSkipUnanswered'],
};

// PR 415: per-criterion description (a hint for whoever fills the sheet) and the explanation rule.
const noteAnswersSchema = z.array(z.string().regex(/^(unchecked|\d{1,4})$/)).max(50);
function itemNoteShape() {
  return {
    description: richTextSchema(2000).nullable().optional(),
    descriptionEnabled: z.boolean().default(false),
    // PR 457: left out, the rule of the criterion's scale (if any) is taken; Prisma's default is "off".
    noteRule: z.enum(['off', 'always', 'on_answers']).optional(),
    noteAnswers: noteAnswersSchema.optional(),
    noteRequired: z.boolean().optional(),
  };
}

export const createChecklistItemSchema = z
  .object({
    text: richTextSchema(500, 1),
    points: z.number().int().min(0).max(1000).default(0),
    isRequired: z.boolean().default(true),
    photoRequired: z.boolean().default(false),
    weight: z.number().int().min(1).max(100).default(1),
    allowSkip: z.boolean().default(false),
    autoSkipUnanswered: z.boolean().default(false),
    // Omitted: tenant Yes/No default (PR 358). Explicit null: legacy checklist scoring.
    // Optional reusable evaluation scale (PR 293) -- independent of scoringMode='scale'/
    // Checklist.scaleLevels above. Validity (exists in org, not archived) is checked in the
    // service, not here (needs a DB lookup this schema can't do).
    scaleId: z.guid().nullable().optional(),
    // Optional ChecklistItemGroup (PR 296 observation-sheet builder). Validity (exists in org,
    // belongs to the same checklist) is checked in the service.
    groupId: z.guid().optional(),
    ...itemNoteShape(),
    ...z.object(itemAnswerShape).partial().shape,
  })
  .refine(requiresAllowSkipForAutoSkip, AUTO_SKIP_REQUIRES_ALLOW_SKIP_ISSUE).refine(numberLimitsInOrder, NUMBER_LIMITS_ISSUE);
export type CreateChecklistItemInput = z.infer<typeof createChecklistItemSchema>;

// Note: the allowSkip/autoSkipUnanswered invariant above is intentionally NOT enforced here — a
// partial update may set only one of the two fields while the other keeps its current DB value,
// which this schema can't see. ChecklistsService.updateItem() checks the invariant against the
// merged (current + incoming) state instead.
export const updateChecklistItemSchema = z
  .object({
    text: richTextSchema(500, 1),
    points: z.number().int().min(0).max(1000),
    isRequired: z.boolean(),
    photoRequired: z.boolean(),
    order: z.number().int().min(0),
    weight: z.number().int().min(1).max(100),
    allowSkip: z.boolean(),
    autoSkipUnanswered: z.boolean(),
    scaleId: z.guid().nullable(),
    groupId: z.guid().nullable(),
    description: richTextSchema(2000).nullable(),
    descriptionEnabled: z.boolean(),
    noteRule: z.enum(['off', 'always', 'on_answers']),
    noteAnswers: noteAnswersSchema.nullable(),
    noteRequired: z.boolean(),
    ...itemAnswerShape,
  })
  .partial().refine(numberLimitsInOrder, NUMBER_LIMITS_ISSUE);
export type UpdateChecklistItemInput = z.infer<typeof updateChecklistItemSchema>;

// ---- PR 296: item groups ("Группы и критерии") ----

export const createChecklistItemGroupSchema = z.object({
  title: richTextSchema(120, 1).default('Новая группа'),
});
export type CreateChecklistItemGroupInput = z.infer<typeof createChecklistItemGroupSchema>;

export const updateChecklistItemGroupSchema = z
  .object({
    title: richTextSchema(120, 1),
    order: z.number().int().min(0),
  })
  .partial();
export type UpdateChecklistItemGroupInput = z.infer<typeof updateChecklistItemGroupSchema>;

// PR 402: deleting a group either removes its criteria too or keeps them without a group.
export const deleteChecklistItemGroupQuerySchema = z.object({
  items: z.enum(['delete', 'keep']).default('keep'),
});
export type DeleteChecklistItemGroupQuery = z.infer<typeof deleteChecklistItemGroupQuerySchema>;

// PR 402: whole-layout reorder (drag-and-drop) — groups in order, each with its criteria, plus
// the criteria that stay outside any group.
export const updateChecklistLayoutSchema = z.object({
  groups: z.array(z.object({ id: z.guid(), itemIds: z.array(z.guid()).max(2000) })).max(500),
  ungroupedItemIds: z.array(z.guid()).max(2000),
});
export type UpdateChecklistLayoutInput = z.infer<typeof updateChecklistLayoutSchema>;
