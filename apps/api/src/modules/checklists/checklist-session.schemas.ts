import { richTextSchema } from '@lms/shared/rich-text';
import { DESCRIPTION_MARKUP_LIMIT } from '@lms/shared/checklist-description';
import { z } from 'zod';
import { UserRole } from '@prisma/client';
import { FEEDBACK_TEXT_MAX_LENGTH } from './checklist-feedback-layout.js';
import { highlightColorSchema, checklistGeolocationPolicySchema } from './checklist-fields.schemas.js';

// Requests about workplace sessions: module settings, planning, conducting, location and scores.

// ---- Workplace-training session settings (docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md) ----
// checklistGeolocationPolicySchema itself is declared near the top of this file (reused by the
// PR 296 checklist-level defaultLocationCapturePolicy field above).

export const checklistFeedbackVisibilitySchema = z.enum(['after_completion', 'live']);

export const updateChecklistWorkplaceSettingsSchema = z
  .object({
    moduleEnabled: z.boolean(),
    highPerformanceThreshold: z.number().int().min(0).max(100),
    // Nullable, not just optional: an admin must be able to explicitly clear a threshold they
    // previously set, not just leave it unspecified in the request body.
    criticalThreshold: z.number().int().min(0).max(100).nullable(),
    lowThreshold: z.number().int().min(0).max(100).nullable(),
    defaultGeolocationPolicy: checklistGeolocationPolicySchema,
    feedbackVisibility: checklistFeedbackVisibilitySchema,
    // PR 369б: highlight colours of the result bands; null returns a band to its default.
    resultColorLow: highlightColorSchema.nullable(),
    resultColorMid: highlightColorSchema.nullable(),
    resultColorHigh: highlightColorSchema.nullable(),
    observerEligibility: z.enum(['any_user', 'selected_roles', 'selected_users']),
    observerRoles: z.array(z.nativeEnum(UserRole)).max(5).refine((roles) => new Set(roles).size === roles.length, 'Duplicate observer roles'),
    observerUserIds: z.array(z.guid()).max(500).refine((ids) => new Set(ids).size === ids.length, 'Duplicate observer users'),
  })
  .partial()
  .strict()
  .refine(
    (input) =>
      input.criticalThreshold === undefined ||
      input.lowThreshold === undefined ||
      input.criticalThreshold === null ||
      input.lowThreshold === null ||
      input.criticalThreshold >= input.lowThreshold,
    { message: 'criticalThreshold must be greater than or equal to lowThreshold', path: ['criticalThreshold'] },
  );
export type UpdateChecklistWorkplaceSettingsInput = z.infer<typeof updateChecklistWorkplaceSettingsSchema>;

// ---- Sessions (docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md, PR 289 lifecycle) ----

export const checklistSessionStatusSchema = z.enum(['scheduled', 'in_progress', 'paused', 'completed', 'cancelled']);

// PR 301: an optional client-generated key (kept identical across a network retry of the exact
// same request) that lets create/transition/recalculate detect "this is my own retry" and replay
// the first call's stored response instead of risking a duplicate mutation. Never required --
// omitting it just means no replay protection beyond the DB-level guards that already exist
// (the instance-scoped unique constraint, optimistic-concurrency version checks).
const idempotencyKeySchema = z.string().trim().min(1).max(200).optional();
const sessionDurationMinutesSchema = z.number().int().min(1).max(1440).nullable().optional();

export const createChecklistSessionSchema = z
  .object({
    instanceId: z.guid(),
    observerId: z.guid().toLowerCase(),
    scheduledAt: z.string().datetime().nullable().optional(),
    durationMinutes: sessionDurationMinutesSchema,
    locationCapturePolicy: checklistGeolocationPolicySchema.optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();
export type CreateChecklistSessionInput = z.infer<typeof createChecklistSessionSchema>;

// Allowed only while the session is still `scheduled` — enforces "no participant changes after start".
export const updateChecklistSessionSchema = z
  .object({
    observerId: z.guid().toLowerCase().optional(),
    scheduledAt: z.string().datetime().nullable().optional(),
    durationMinutes: sessionDurationMinutesSchema,
    locationCapturePolicy: checklistGeolocationPolicySchema.optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    version: z.number().int().min(1),
  })
  .strict();
export type UpdateChecklistSessionInput = z.infer<typeof updateChecklistSessionSchema>;

// `version` is the client's expected current version — a mismatch means someone else already
// transitioned this session and the caller must reload before retrying (409).
export const checklistSessionTransitionSchema = z
  .object({ version: z.number().int().min(1), idempotencyKey: idempotencyKeySchema })
  .strict();
export type ChecklistSessionTransitionInput = z.infer<typeof checklistSessionTransitionSchema>;

// ---- PR 333: message to the session participant ----
export const sendChecklistSessionMessageSchema = z.object({ message: z.string().trim().min(1).max(500) }).strict();
export type SendChecklistSessionMessageInput = z.infer<typeof sendChecklistSessionMessageSchema>;

// ---- PR 302: observer unavailable -- an orthogonal business flag, not a lifecycle transition ----
export const markChecklistSessionObserverUnavailableSchema = z
  .object({ reason: z.string().trim().min(1).max(500), version: z.number().int().min(1) })
  .strict();
export type MarkChecklistSessionObserverUnavailableInput = z.infer<typeof markChecklistSessionObserverUnavailableSchema>;

// Structured feedback (PR 297 observer conduct screen): session-level, saved during/after the
// observation. Every field optional so the observer can save partial progress (autosave) --
// `version` is still required, matching the rest of the session mutation endpoints' optimistic-
// concurrency contract.
export const submitChecklistSessionFeedbackSchema = z
  .object({
    strengths: richTextSchema(4000).nullable().optional(),
    developmentAreas: richTextSchema(4000).nullable().optional(),
    nextSteps: richTextSchema(4000).nullable().optional(),
    // PR 405: answers by field id of the sheet's feedback layout -- text, or option ids of a choice field.
    answers: z
      .record(
        z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
        z.union([z.string().max(FEEDBACK_TEXT_MAX_LENGTH), z.array(z.string().max(64)).max(100)]).nullable(),
      )
      .refine((answers) => Object.keys(answers).length <= 100, 'Too many answers')
      .optional(),
    version: z.number().int().min(1),
  })
  .strict();
export type SubmitChecklistSessionFeedbackInput = z.infer<typeof submitChecklistSessionFeedbackSchema>;

export const submitChecklistSessionContextSchema = z
  .object({
    values: z.record(z.guid(), z.string().max(DESCRIPTION_MARKUP_LIMIT)).refine((values) => Object.keys(values).length <= 20, 'At most 20 context values are allowed'),
    version: z.number().int().min(1),
  })
  .strict();
export type SubmitChecklistSessionContextInput = z.infer<typeof submitChecklistSessionContextSchema>;

// ---- PR 300: admin-only score recalculation, audited via ChecklistScoreRevision ----
// `reason` is required (not merely encouraged) -- the plan explicitly calls for a required
// reason on every recalculation, since it's an admin overriding a learner/observer-facing result.
export const checklistScoreFormulaSchema = z.enum(['snapshot', 'criteria']);
export type ChecklistScoreFormula = z.infer<typeof checklistScoreFormulaSchema>;
export const recalculateChecklistScoreSchema = z
  .object({ reason: z.string().trim().min(1).max(500), formula: checklistScoreFormulaSchema.optional(), idempotencyKey: idempotencyKeySchema })
  .strict();
export type RecalculateChecklistScoreInput = z.infer<typeof recalculateChecklistScoreSchema>;

export const checklistSessionQuerySchema = z.object({
  status: checklistSessionStatusSchema.optional(),
  observerId: z.guid().toLowerCase().optional(),
  checklistId: z.guid().optional(),
  learnerId: z.guid().optional(),
  // PR 325: the learner's current primary department (same definition as manager analytics).
  departmentId: z.guid().optional(),
  // Matches the admin sessions list screen's "Период" filter -- against scheduledAt.
  scheduledFrom: z.string().datetime().optional(),
  scheduledTo: z.string().datetime().optional(),
  // Matches the admin sessions list screen's free-text search -- employee name or checklist title.
  search: z.string().trim().min(1).max(120).optional(),
  overdueOnly: z.enum(['true', 'false']).optional(),
  // PR 332: `recent` lists newest-started first (the observer's "past sessions" block); the default
  // keeps the schedule order every other screen relies on.
  sort: z.enum(['scheduled', 'recent']).default('scheduled'),
  // PR 332: leave the session currently open out of its own history.
  excludeSessionId: z.guid().optional(),
  // PR 336: only the export route reads it (audit); lists ignore it.
  format: z.enum(['csv', 'xlsx']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ChecklistSessionQuery = z.infer<typeof checklistSessionQuerySchema>;

// ---- Criteria/skip/scoring v1 + geolocation (PR 290) ----

export const checklistLocationCapturePointSchema = z.enum(['start', 'end']);
export const checklistLocationCaptureStatusSchema = z.enum(['captured', 'denied', 'unavailable']);

// `getCurrentPosition` (never `watchPosition`) is a client-side constraint this schema can't
// enforce directly -- what it does enforce is the server-observable half of "start/end only, no
// continuous tracking": exactly one report per capture point (@@unique on the table), and
// coordinates present if and only if the browser actually produced a position.
export const submitChecklistLocationCaptureSchema = z
  .object({
    status: checklistLocationCaptureStatusSchema,
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    accuracyMeters: z.number().min(0).optional(),
    // Required only when an admin submits on behalf of the observer under a `required` policy --
    // ChecklistSessionService enforces exactly when this is mandatory (it depends on who the
    // caller is and the session's policy, neither of which this schema can see).
    overrideReason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .refine(
    (input) => (input.status === 'captured' ? input.latitude !== undefined && input.longitude !== undefined : input.latitude === undefined && input.longitude === undefined),
    {
      message: 'latitude/longitude are required when status is "captured" and must be omitted otherwise',
      path: ['latitude'],
    },
  );
export type SubmitChecklistLocationCaptureInput = z.infer<typeof submitChecklistLocationCaptureSchema>;

// ---- Admin API: bulk create, repeat, participant/checklist lookup (PR 292) ----

export const MAX_BULK_CHECKLIST_SESSION_RECIPIENTS = 100;

const recipientSessionScheduleSchema = z.object({
  learnerId: z.guid(),
  scheduledAt: z.string().datetime(),
  durationMinutes: sessionDurationMinutesSchema,
  timezone: z.string().trim().min(1).max(64).optional(),
}).strict();

// Bulk create is intentionally NOT a variant of the single-create schema: each recipient becomes
// an independent (ChecklistInstance, ChecklistSession) pair, so this always takes checklistId +
// learnerIds, never a pre-existing instanceId (single create still requires one).
export const bulkCreateChecklistSessionSchema = z
  .object({
    checklistId: z.guid(),
    learnerIds: z.array(z.guid()).min(1).max(MAX_BULK_CHECKLIST_SESSION_RECIPIENTS),
    observerId: z.guid().toLowerCase(),
    scheduledAt: z.string().datetime().nullable().optional(),
    durationMinutes: sessionDurationMinutesSchema,
    schedules: z.array(recipientSessionScheduleSchema).min(1).max(MAX_BULK_CHECKLIST_SESSION_RECIPIENTS).optional(),
    locationCapturePolicy: checklistGeolocationPolicySchema.optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (!input.schedules) return;
    const learners = new Set(input.learnerIds);
    const scheduledLearners = new Set(input.schedules.map((schedule) => schedule.learnerId));
    if (scheduledLearners.size !== input.schedules.length ||
        scheduledLearners.size !== learners.size ||
        input.schedules.some((schedule) => !learners.has(schedule.learnerId))) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['schedules'],
        message: 'Provide exactly one schedule for each selected learner, without duplicates or additional learners',
      });
    }
  });
export type BulkCreateChecklistSessionInput = z.infer<typeof bulkCreateChecklistSessionSchema>;

export const importChecklistSessionsSchema = z.object({
  operationId: z.guid(),
  checklistId: z.guid(),
  observerId: z.guid().toLowerCase(),
  scheduledAt: z.string().datetime().nullable().optional(),
  durationMinutes: sessionDurationMinutesSchema,
  locationCapturePolicy: checklistGeolocationPolicySchema.optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
}).strict();
export type ImportChecklistSessionsInput = z.infer<typeof importChecklistSessionsSchema>;

export const checklistSessionParticipantRoleSchema = z.enum(['learner', 'observer']);
export const checklistSessionParticipantsQuerySchema = z.object({
  role: checklistSessionParticipantRoleSchema,
  // PR 397: with it the observer list follows that sheet's observer override.
  checklistId: z.guid().optional(),
  search: z.string().trim().min(1).max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ChecklistSessionParticipantsQuery = z.infer<typeof checklistSessionParticipantsQuerySchema>;

// PR 373: explicit selection; all observations must be authorized before any export is returned.
export const checklistSessionSummaryQuerySchema = z.object({
  ids: z.preprocess((value) => typeof value === 'string' ? value.split(',') : value,
    z.array(z.guid()).min(1).max(50).refine((ids) => new Set(ids).size === ids.length, 'Duplicate session IDs')),
  format: z.enum(['csv', 'xlsx']).default('xlsx'),
}).strict();
export type ChecklistSessionSummaryQuery = z.infer<typeof checklistSessionSummaryQuerySchema>;
