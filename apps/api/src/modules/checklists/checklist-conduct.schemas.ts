import { z } from 'zod';
import { checklistInstanceStatusSchema } from './checklist-fields.schemas.js';

// Requests about assigning a check, filling it in and reviewing it, including the entry by link or QR code.

export const assignChecklistSchema = z.object({
  userId: z.guid(),
  dueAt: z.string().datetime().optional(),
  reviewerId: z.guid().nullable().optional(),
});
export type AssignChecklistInput = z.infer<typeof assignChecklistSchema>;

export const MAX_BULK_CHECKLIST_TARGETS = 100;
export const MAX_BULK_CHECKLIST_RECIPIENTS = 1_000;

const bulkChecklistTargetSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('user'), id: z.guid() }).strict(),
  z.object({ type: z.literal('group'), id: z.guid() }).strict(),
  z.object({ type: z.literal('manager_team') }).strict(),
]);

export const bulkAssignChecklistSchema = z.object({
  targets: z.array(bulkChecklistTargetSchema).min(1).max(MAX_BULK_CHECKLIST_TARGETS),
  dueAt: z.string().datetime().optional(),
}).strict();
export type BulkAssignChecklistInput = z.infer<typeof bulkAssignChecklistSchema>;

export const reviewChecklistItemResultSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  comment: z.string().trim().max(1000).optional(),
});
export type ReviewChecklistItemResultInput = z.infer<typeof reviewChecklistItemResultSchema>;

export const skipChecklistItemSchema = z.object({ comment: z.string().trim().max(1000).optional() }).strict();
export type SkipChecklistItemInput = z.infer<typeof skipChecklistItemSchema>;

// PR 477: hand an unfinished self-filled check over to a colleague; `expectedUpdatedAt` is the version the screen has seen.
export const transferChecklistInstanceSchema = z.object({
  toUserId: z.guid(),
  note: z.string().trim().max(500).optional(),
  expectedUpdatedAt: z.string().datetime().optional(),
}).strict();
export const assignChecklistReviewerSchema = z.object({ reviewerId: z.guid().nullable() }).strict();
export const checklistQueueQuerySchema = z.object({
  assignment: z.enum(['mine', 'unassigned', 'all']).default('mine'),
  checklistId: z.guid().optional(), learnerId: z.guid().optional(),
  status: checklistInstanceStatusSchema.optional(), passed: z.enum(['true', 'false']).optional(),
  from: z.string().datetime().optional(), to: z.string().datetime().optional(),
  // PR 468: passes through the public link or QR code (no account): only those, or none of them.
  guests: z.enum(['only', 'hide']).optional(),
  page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ChecklistQueueQuery = z.infer<typeof checklistQueueQuerySchema>;

// PR 464: entry to a free checklist by link / QR code. `expectedChangedAt` is the stamp the screen saw (null = never changed).
export const updateChecklistPublicAccessSchema = z.object({
  access: z.enum(['off', 'registered', 'everyone']).optional(),
  guestNameRequired: z.boolean().optional(),
  guestPhotosAllowed: z.boolean().optional(),
  /** PR 465: guest passes that may be started per sheet in 24 hours. */
  dailyLimit: z.number().int().min(1).max(10_000).optional(),
  expectedChangedAt: z.string().datetime().nullable().optional(),
}).strict().refine((value) => value.access !== undefined || value.guestNameRequired !== undefined || value.guestPhotosAllowed !== undefined || value.dailyLimit !== undefined, { message: 'Nothing to change' });
export type UpdateChecklistPublicAccessInput = z.infer<typeof updateChecklistPublicAccessSchema>;

// PR 465: the guest side of the link. The captcha answer travels with the start and with the final send.
const captchaFields = {
  captchaChallenge: z.string().min(1).max(200),
  captchaCode: z.string().min(1).max(32),
};
export const startPublicChecklistSchema = z.object({
  guestName: z.string().max(200).optional(),
  ...captchaFields,
}).strict();
export type StartPublicChecklistInput = z.infer<typeof startPublicChecklistSchema>;
export const finishPublicChecklistSchema = z.object(captchaFields).strict();
export type FinishPublicChecklistInput = z.infer<typeof finishPublicChecklistSchema>;
