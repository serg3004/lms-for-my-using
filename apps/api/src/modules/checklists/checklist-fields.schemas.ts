import { richTextSchema } from '@lms/shared/rich-text';
import { z } from 'zod';
import { HIGHLIGHT_COLOR_PATTERN, normalizeHighlightColor } from './checklist-colors.js';

// Field values shared by the checklist request schemas (statuses, modes, colours, context fields, levels).

// PR 369б: free colour choice, but only a strict #RRGGBB value is ever stored (no CSS injection).
export const highlightColorSchema = z.string().regex(HIGHLIGHT_COLOR_PATTERN, 'color must be #RRGGBB').transform(normalizeHighlightColor);

export const checklistStatusSchema = z.enum(['draft', 'published', 'archived']);
export const checklistScoringModeSchema = z.enum(['sum_points', 'all_required', 'scale', 'none']);
export const checklistInstanceStatusSchema = z.enum(['assigned', 'in_progress', 'submitted', 'completed', 'expired']);
export const checklistReviewStatusSchema = z.enum(['pending', 'approved', 'rejected']);
// Also used below by the PR 296 checklist-level defaultLocationCapturePolicy field, not just the
// workplace-session settings section further down this file.
/** PR 511: how one checklist refines what the organization allows. */
export const checklistInputModeSchema = z.enum(['inherit', 'on', 'off']);
export const checklistGeolocationPolicySchema = z.enum(['off', 'optional', 'required']);

// ---- PR 296: observation-sheet builder (context fields, item groups, sheet-level settings) ----

export const checklistPreSessionVisibilitySchema = z.enum(['full', 'structure_only', 'none']);
export const checklistAccessModeSchema = z.enum(['assigned', 'free']);
export const checklistContextFieldTypeSchema = z.enum(['text', 'textarea', 'date']);

export const contextFieldSchema = z.object({
  id: z.guid(),
  label: richTextSchema(120, 1),
  type: checklistContextFieldTypeSchema,
  required: z.boolean(),
  order: z.number().int().min(0),
});
export type ContextField = z.infer<typeof contextFieldSchema>;

export const scaleLevelSchema = z.object({
  level: z.number().int().min(1),
  label: z.string().trim().min(1).max(80),
  description: richTextSchema(500).optional(),
  points: z.number().int().min(0),
});
export type ScaleLevel = z.infer<typeof scaleLevelSchema>;
