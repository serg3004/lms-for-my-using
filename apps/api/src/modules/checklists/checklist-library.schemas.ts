import { z } from 'zod';
import { answerOptionSchema } from './checklist-feedback-layout.js';
import { highlightColorSchema } from './checklist-fields.schemas.js';

// Requests about the reusable libraries: evaluation scales and answer sets.

// ---- Evaluation scales (PR 293) ----
//
// Tenant-scoped, reusable evaluation scale library, referenced per-criterion via
// ChecklistItem.scaleId. Coexists with (does not replace) the checklist-level
// scoringMode='scale' + Checklist.scaleLevels mechanism above -- see ADR_CHECKLIST_SESSION_OVERLAY.md.

export const checklistScaleStatusSchema = z.enum(['active', 'archived']);

export const checklistScaleLevelInputSchema = z.object({
  value: z.number().int().min(1),
  label: z.string().trim().min(1).max(80),
  score: z.number().int().min(0).max(1000),
  color: highlightColorSchema.nullable().optional(),
});
export type ChecklistScaleLevelInput = z.infer<typeof checklistScaleLevelInputSchema>;

const hasUniqueLevelValues = (levels: ChecklistScaleLevelInput[]) => new Set(levels.map((level) => level.value)).size === levels.length;
const UNIQUE_LEVEL_VALUES_ISSUE = { message: 'level values must be unique within a scale', path: ['levels'] };

// Levels are always a full, ordered replacement, never a partial patch -- a scale is small enough
// (max 20 levels, mirroring scaleLevelSchema above) that there is no meaningful "just add one
// level" operation distinct from "here is the complete level set now".
// PR 457: the scale's default explanation rule; answers are level values.
const scaleNoteShape = {
  noteRule: z.enum(['off', 'on_answers']).optional(),
  noteAnswers: z.array(z.string().regex(/^\d{1,4}$/)).max(50).optional(),
  noteRequired: z.boolean().optional(),
};
const SCALE_NOTE_ANSWERS_ISSUE = { message: 'Choose answers of this scale that open the explanation', path: ['noteAnswers'] };
const scaleNoteValid = (input: { noteRule?: string; noteAnswers?: string[]; levels?: { value: number }[] }) => {
  if (input.noteRule !== 'on_answers') return true;
  const answers = input.noteAnswers ?? [];
  if (answers.length === 0) return false;
  return !input.levels || answers.every((answer) => input.levels!.some((level) => String(level.value) === answer));
};

export const createChecklistScaleSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    levels: z.array(checklistScaleLevelInputSchema).min(2).max(20),
    ...scaleNoteShape,
  })
  .strict()
  .refine((input) => hasUniqueLevelValues(input.levels), UNIQUE_LEVEL_VALUES_ISSUE)
  .refine(scaleNoteValid, SCALE_NOTE_ANSWERS_ISSUE);
export type CreateChecklistScaleInput = z.infer<typeof createChecklistScaleSchema>;

// Update replaces name and/or the full level set -- never partial-patches individual levels. Only
// permitted for a scale used by assigned checklists too (PR 369): instance snapshots keep started
// sessions unchanged. Archiving is a separate endpoint, not part of this schema.
export const updateChecklistScaleSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    levels: z.array(checklistScaleLevelInputSchema).min(2).max(20),
    ...scaleNoteShape,
  })
  .partial()
  .strict()
  .refine((input) => !input.levels || hasUniqueLevelValues(input.levels), UNIQUE_LEVEL_VALUES_ISSUE)
  .refine(scaleNoteValid, SCALE_NOTE_ANSWERS_ISSUE);
export type UpdateChecklistScaleInput = z.infer<typeof updateChecklistScaleSchema>;

// PR 343: "Make a copy" of a scale (the way to change an in-use one). The client sends the localized
// copy name; without it the server falls back to "<name> (copy)".
export const copyChecklistScaleSchema = z.object({ name: z.string().trim().min(1).max(255).optional() }).strict();
export type CopyChecklistScaleInput = z.infer<typeof copyChecklistScaleSchema>;

// ---- PR 405: reusable answer sets for choice fields of the feedback section ----
// Not scales: options carry a name and an optional description only (no score, no colour).
const answerOptionsSchema = z
  .array(answerOptionSchema)
  .min(1)
  .max(50)
  .refine((options) => new Set(options.map((option) => option.id)).size === options.length, 'Option ids must be unique');
export const createChecklistAnswerSetSchema = z.object({ name: z.string().trim().min(1).max(255), options: answerOptionsSchema }).strict();
export type CreateChecklistAnswerSetInput = z.infer<typeof createChecklistAnswerSetSchema>;
export const updateChecklistAnswerSetSchema = z
  .object({ name: z.string().trim().min(1).max(255), options: answerOptionsSchema })
  .partial()
  .strict();
export type UpdateChecklistAnswerSetInput = z.infer<typeof updateChecklistAnswerSetSchema>;
export const copyChecklistAnswerSetSchema = z.object({ name: z.string().trim().min(1).max(255).optional() }).strict();
