import { richTextSchema } from '@lms/shared/rich-text';
import { DESCRIPTION_MARKUP_LIMIT } from '@lms/shared/checklist-description';
import { FOLDER_COLORS } from '@lms/shared/constants/folder-colors';
import { z } from 'zod';

import { analyticsFieldFiltersSchema, fieldKeySchema } from '../user-fields/public.js';
import { UserRole } from '@prisma/client';

import { HIGHLIGHT_COLOR_PATTERN, normalizeHighlightColor } from './checklist-colors.js';
import { APPEARANCE_MARKUP_LIMIT, sanitizeAppearance } from '@lms/shared/checklist-appearance';
import { answerOptionSchema, feedbackLayoutSchema, FEEDBACK_TEXT_MAX_LENGTH } from './checklist-feedback-layout.js';


// PR 369б: free colour choice, but only a strict #RRGGBB value is ever stored (no CSS injection).
const highlightColorSchema = z.string().regex(HIGHLIGHT_COLOR_PATTERN, 'color must be #RRGGBB').transform(normalizeHighlightColor);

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

export const checklistListQuerySchema = z.object({
  status: checklistStatusSchema.optional(),
  search: z.string().trim().max(200).optional(),
});
export type ChecklistListQuery = z.infer<typeof checklistListQuerySchema>;

// PR 394: one action over many sheets; the server skips what the caller may not change.
export const bulkChecklistActionSchema = z
  .object({
    action: z.enum(['archive', 'draft', 'publish', 'delete', 'move']),
    ids: z.array(z.guid()).min(1).max(100),
    // Only for `move`: the target folder, null = the root. The key must be present for a move.
    folderId: z.guid().nullable().optional(),
  })
  .refine((input) => input.action !== 'move' || input.folderId !== undefined, { message: 'folderId is required for move', path: ['folderId'] });
export type BulkChecklistActionInput = z.infer<typeof bulkChecklistActionSchema>;

// PR 395: checklist folders. Existence, visibility, depth and name clashes are checked in the service.
const folderNameSchema = z.string().trim().min(1).max(255);
/** PR 515: employees a folder is opened to by name; existence and role are checked in the service. */
const folderSharedUsersSchema = z.array(z.guid()).max(200).transform((ids) => [...new Set(ids)]);
/** PR 576: the roles a folder can be opened to (the administrator always sees every folder). */
export const FOLDER_ACCESS_ROLES = ['manager', 'instructor', 'mentor'] as const;
const folderAccessRolesSchema = z.array(z.enum(FOLDER_ACCESS_ROLES)).max(FOLDER_ACCESS_ROLES.length).transform((roles) => [...new Set(roles)]);
export const createChecklistFolderSchema = z.object({
  name: folderNameSchema,
  parentId: z.guid().nullable().optional(),
  visibleToStaff: z.boolean().optional(),
  accessRoles: folderAccessRolesSchema.optional(),
  color: z.enum(FOLDER_COLORS).optional(),
  sharedUserIds: folderSharedUsersSchema.optional(),
});
export type CreateChecklistFolderInput = z.infer<typeof createChecklistFolderSchema>;
export const updateChecklistFolderSchema = z
  .object({ name: folderNameSchema, parentId: z.guid().nullable(), visibleToStaff: z.boolean(), accessRoles: folderAccessRolesSchema, color: z.enum(FOLDER_COLORS), sharedUserIds: folderSharedUsersSchema })
  .partial()
  .refine((input) => Object.keys(input).length > 0, { message: 'Nothing to change' });
export type UpdateChecklistFolderInput = z.infer<typeof updateChecklistFolderSchema>;

/** PR 407: partial success with the same per-folder access and tree rules as single operations. */
export const bulkChecklistFolderSchema = z.object({
  ids: z.array(z.guid()).min(1).max(100),
  action: z.enum(['move', 'delete']),
  parentId: z.guid().nullable().optional(),
}).strict().refine((input) => input.action !== 'move' || input.parentId !== undefined, { message: 'parentId is required for move', path: ['parentId'] });
export type BulkChecklistFolderInput = z.infer<typeof bulkChecklistFolderSchema>;

/** PR 422: unknown kinds, non-#RRGGBB colours and values outside the fixed sets are cut, not rejected. */
export const appearanceSchema = z
  .unknown()
  .refine((value) => JSON.stringify(value ?? null).length <= APPEARANCE_MARKUP_LIMIT, 'Appearance is too large')
  .transform((value) => sanitizeAppearance(value));

export const createChecklistSchema = z.object({
  organizationId: z.guid(),
  title: richTextSchema(200, 1),
  folderId: z.guid().nullable().optional(),
  description: richTextSchema(2000).optional(),
  scoringMode: checklistScoringModeSchema.default('sum_points'),
  passThreshold: z.number().int().min(0).max(100).default(80),
  scaleLevels: z.array(scaleLevelSchema).max(20).optional(),
  requiresReview: z.boolean().default(false),
  contextFields: z.array(contextFieldSchema).max(20).optional(),
  defaultLocationCapturePolicy: checklistGeolocationPolicySchema.optional(),
  preSessionVisibility: checklistPreSessionVisibilitySchema.default('structure_only'),
  allowFinishIncomplete: z.boolean().default(false),
  forbidGalleryPhotos: z.boolean().default(false),
  dictationMode: checklistInputModeSchema.default('inherit'),
  voiceNotesMode: checklistInputModeSchema.default('inherit'),
  feedbackEnabled: z.boolean().default(true),
  feedbackRequired: z.boolean().default(false),
  // PR 405: configurable feedback section; absent/null = the classic three text fields.
  feedbackLayout: feedbackLayoutSchema.nullable().optional(),
  allowSkipAll: z.boolean().default(false),
  // PR 422: block appearance; absent/null = the standard look.
  appearance: appearanceSchema.optional(),
  showNumbering: z.boolean().default(true),
  // PR 437: false hides the extra pictures of the sheet when it is filled in (the editor keeps them).
  showSheetPhotos: z.boolean().default(true),
  showPointsToLearner: z.boolean().default(false),
  signatureRequired: z.boolean().default(false),
  accessMode: checklistAccessModeSchema.default('assigned'),
  allowEditByAll: z.boolean().default(false),
});
export type CreateChecklistInput = z.infer<typeof createChecklistSchema>;

export const checklistTemplatesQuerySchema = z.object({
  locale: z.string().trim().max(10).optional(),
});

export const createChecklistFromTemplateSchema = z.object({
  templateKey: z.string().trim().min(1).max(80),
  folderId: z.guid().nullable().optional(),
  locale: z.string().trim().max(10).optional(),
});

// ---- PR 367: administrator-only result deletion and organization templates ----
export const deleteChecklistResultSchema = z.object({ reason: z.string().trim().min(3).max(500) });
export const createChecklistOrgTemplateSchema = z.object({
  sourceChecklistId: z.guid(),
  title: richTextSchema(200, 1).optional(),
  description: richTextSchema(2000).nullable().optional(),
});
export const updateChecklistOrgTemplateSchema = z
  .object({ title: richTextSchema(200, 1), description: richTextSchema(2000).nullable() })
  .partial()
  .refine((input) => Object.keys(input).length > 0, { message: 'Nothing to update' });
export const createChecklistFromOrgTemplateSchema = z.object({ templateId: z.guid(), folderId: z.guid().nullable().optional() });

// PR 397: per-sheet overrides of the organization module settings. `null` returns a group to "as in the
// organization"; the geolocation group is the sheet's own `defaultLocationCapturePolicy` (null = inherit).
const feedbackVisibilityValues = z.enum(['after_completion', 'live']);
export const checklistModuleSettingsSchema = z
  .object({
    thresholds: z.object({ high: z.number().int().min(0).max(100), low: z.number().int().min(0).max(100) }).strict().nullable(),
    resultColors: z.object({ low: highlightColorSchema, mid: highlightColorSchema, high: highlightColorSchema }).strict().nullable(),
    feedbackVisibility: feedbackVisibilityValues.nullable(),
    observers: z.object({
      eligibility: z.enum(['any_user', 'selected_roles', 'selected_users']),
      roles: z.array(z.nativeEnum(UserRole)).max(5).refine((roles) => new Set(roles).size === roles.length, 'Duplicate observer roles'),
      userIds: z.array(z.guid()).max(500).refine((ids) => new Set(ids).size === ids.length, 'Duplicate observer users'),
    }).strict().nullable(),
  })
  .partial()
  .strict();
export type ChecklistModuleSettingsInput = z.infer<typeof checklistModuleSettingsSchema>;

export const updateChecklistSchema = z
  .object({
    title: richTextSchema(200, 1),
    description: richTextSchema(2000).nullable(),
    status: checklistStatusSchema,
    scoringMode: checklistScoringModeSchema,
    passThreshold: z.number().int().min(0).max(100),
    scaleLevels: z.array(scaleLevelSchema).max(20).nullable(),
    requiresReview: z.boolean(),
    contextFields: z.array(contextFieldSchema).max(20).nullable(),
    defaultLocationCapturePolicy: checklistGeolocationPolicySchema.nullable(),
    preSessionVisibility: checklistPreSessionVisibilitySchema,
    allowFinishIncomplete: z.boolean(),
    forbidGalleryPhotos: z.boolean(),
    dictationMode: checklistInputModeSchema,
    voiceNotesMode: checklistInputModeSchema,
    feedbackEnabled: z.boolean(),
    feedbackRequired: z.boolean(),
    feedbackLayout: feedbackLayoutSchema.nullable(),
    allowSkipAll: z.boolean(),
    appearance: appearanceSchema,
    showNumbering: z.boolean(),
    showSheetPhotos: z.boolean(),
    showPointsToLearner: z.boolean(),
    signatureRequired: z.boolean(),
    accessMode: checklistAccessModeSchema,
    pinned: z.boolean(),
    allowEditByAll: z.boolean(),
    // PR 395: move the sheet into a folder; null = back to the root.
    folderId: z.guid().nullable(),
    moduleSettings: checklistModuleSettingsSchema,
  })
  .partial();
export type UpdateChecklistInput = z.infer<typeof updateChecklistSchema>;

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

// Plan 28.11 (9): a number answer with its limits, and a follow-up question that names the explanation field.
const itemAnswerShape = {
  answerKind: z.enum(['mark', 'number']),
  numberMin: z.number().min(-1_000_000).max(1_000_000).nullable(),
  numberMax: z.number().min(-1_000_000).max(1_000_000).nullable(),
  unit: z.string().trim().max(20).nullable(),
  noteQuestion: z.string().trim().max(300).nullable(),
};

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
  .refine(requiresAllowSkipForAutoSkip, AUTO_SKIP_REQUIRES_ALLOW_SKIP_ISSUE);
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
  .partial();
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
export type SignChecklistInstanceInput = z.infer<typeof signChecklistInstanceSchema>;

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
export const checklistAnalyticsQuerySchema = z.object({
  checklistId: z.guid().optional(), from: z.string().datetime().optional(), to: z.string().datetime().optional(),
});
export type ChecklistAnalyticsQuery = z.infer<typeof checklistAnalyticsQuerySchema>;

// ---- PR 299: manager checklist analytics ----
export const checklistManagerAnalyticsQuerySchema = z.object({
  fieldFilters: analyticsFieldFiltersSchema,
  managerId: z.union([z.guid().toLowerCase(), z.literal('unassigned')]).optional(),
  from: z.string().datetime(),
  to: z.string().datetime(),
  checklistId: z.guid().optional(),
  departmentId: z.guid().optional(),
});
export type ChecklistManagerAnalyticsQuery = z.infer<typeof checklistManagerAnalyticsQuerySchema>;

// PR 459: analytics over several sheets (the "Analytics" tab); `checklistIds` is a comma-separated list, empty = every accessible sheet.
// PR 518: several departments or employees at once, sent as a comma separated list.
const analyticsIdList = z.preprocess(
  (value) => (typeof value === 'string' ? value.split(',').map((part) => part.trim().toLowerCase()).filter(Boolean) : value),
  z.array(z.guid()).max(100).optional(),
);

export const checklistSheetAnalyticsQuerySchema = z.object({
  groupByField: fieldKeySchema.optional(),
  fieldFilters: analyticsFieldFiltersSchema,
  from: z.string().datetime(),
  to: z.string().datetime(),
  checklistIds: z.preprocess(
    (value) => (typeof value === 'string' ? value.split(',').map((part) => part.trim().toLowerCase()).filter(Boolean) : value),
    z.array(z.guid()).max(100).optional(),
  ),
  departmentId: z.guid().optional(),
  departmentIds: analyticsIdList,
  employeeIds: analyticsIdList,
  managerId: z.union([z.guid().toLowerCase(), z.literal('unassigned')]).optional(),
  // PR 520: the viewer's offset from UTC in minutes, so the weekday/hour heat map is drawn in their own time.
  tzOffset: z.coerce.number().int().min(-840).max(840).optional(),
});
export type ChecklistSheetAnalyticsQuery = z.infer<typeof checklistSheetAnalyticsQuerySchema>;

// PR 520: the finished results behind one slice of the dashboard: a result band of the pie, or a weekday and two-hour block of the heat map.
export const checklistAnalyticsSliceQuerySchema = checklistSheetAnalyticsQuerySchema.extend({
  result: z.enum(['good', 'mid', 'bad']).optional(),
  weekday: z.coerce.number().int().min(0).max(6).optional(),
  block: z.coerce.number().int().min(0).max(11).optional(),
}).refine((query) => query.result !== undefined || (query.weekday !== undefined && query.block !== undefined), { message: 'Pick a result band or a weekday with a block' });
export type ChecklistAnalyticsSliceQuery = z.infer<typeof checklistAnalyticsSliceQuerySchema>;

// PR 460: one sheet cut by criteria, groups, feedback fields or notes (the notes list is paged by 20).
export const checklistItemAnalyticsQuerySchema = z.object({
  fieldFilters: analyticsFieldFiltersSchema,
  by: z.enum(['criteria', 'groups', 'feedback', 'notes']),
  from: z.string().datetime(),
  to: z.string().datetime(),
  departmentId: z.guid().optional(),
  departmentIds: analyticsIdList,
  employeeIds: analyticsIdList,
  managerId: z.union([z.guid().toLowerCase(), z.literal('unassigned')]).optional(),
  observerId: z.guid().toLowerCase().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  // PR 462: the notes list of one criterion only.
  itemId: z.string().trim().min(1).max(100).optional(),
});
export type ChecklistItemAnalyticsQuery = z.infer<typeof checklistItemAnalyticsQuerySchema>;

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

// PR 463: the export of the "Analytics" tab repeats its current view; the cuts of one sheet need `checklistId`.
export const checklistAnalyticsExportQuerySchema = z.object({
  groupByField: fieldKeySchema.optional(),
  fieldFilters: analyticsFieldFiltersSchema,
  view: z.enum(['sheets', 'criteria', 'groups', 'feedback', 'notes']),
  from: z.string().datetime(),
  to: z.string().datetime(),
  checklistIds: checklistSheetAnalyticsQuerySchema.shape.checklistIds,
  checklistId: z.guid().toLowerCase().optional(),
  departmentId: z.guid().optional(),
  departmentIds: analyticsIdList,
  employeeIds: analyticsIdList,
  managerId: z.union([z.guid().toLowerCase(), z.literal('unassigned')]).optional(),
  // Picked criteria or groups of the screen (empty = all), the text search and the sorting of the table.
  pick: z.preprocess(
    (value) => (typeof value === 'string' ? value.split(',').map((part) => part.trim()).filter(Boolean) : value),
    z.array(z.string().min(1).max(100)).max(500).optional(),
  ),
  q: z.string().trim().min(1).max(120).optional(),
  sort: z.enum(['order', 'completion', 'average']).optional(),
  itemId: z.string().trim().min(1).max(100).optional(),
  // Only recorded in the audit entry: the client builds the .xlsx from the same `rows`.
  format: z.enum(['csv', 'xlsx']).default('csv'),
}).refine((value) => value.view === 'sheets' || value.checklistId !== undefined, { message: 'checklistId is required for a cut of one sheet', path: ['checklistId'] });
export type ChecklistAnalyticsExportQuery = z.infer<typeof checklistAnalyticsExportQuerySchema>;

// PR 336: the export repeats the dashboard filters and the table view (search, toggle, sort).
export const checklistManagerAnalyticsExportQuerySchema = checklistManagerAnalyticsQuerySchema.extend({
  table: z.enum(['employees', 'managers']).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  noCompletion: z.enum(['true', 'false']).optional(),
  // PR 350: band of the employee's average against the settings thresholds.
  performance: z.enum(['low', 'high']).optional(),
  sort: z.enum(['employee', 'department', 'sessions', 'average']).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
  // Only recorded in the audit entry: the client builds the .xlsx from the same `rows`.
  format: z.enum(['csv', 'xlsx']).default('csv'),
});
export type ChecklistManagerAnalyticsExportQuery = z.infer<typeof checklistManagerAnalyticsExportQuerySchema>;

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

// PR 373: explicit selection; all observations must be authorized before any export is returned.
export const checklistSessionSummaryQuerySchema = z.object({
  ids: z.preprocess((value) => typeof value === 'string' ? value.split(',') : value,
    z.array(z.guid()).min(1).max(50).refine((ids) => new Set(ids).size === ids.length, 'Duplicate session IDs')),
  format: z.enum(['csv', 'xlsx']).default('xlsx'),
}).strict();
export type ChecklistSessionSummaryQuery = z.infer<typeof checklistSessionSummaryQuerySchema>;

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

// PR 518: the filters the analytics shows and their order; the same list is kept per user and as the organization default.
export const ANALYTICS_FILTER_KEYS = ['period', 'sheets', 'department', 'employee', 'manager', 'userFields'] as const;
export const checklistAnalyticsFilterSetSchema = z.object({
  filters: z.array(z.enum(ANALYTICS_FILTER_KEYS)).max(ANALYTICS_FILTER_KEYS.length).refine((list) => new Set(list).size === list.length, { message: 'Duplicate filter' }),
  scope: z.enum(['user', 'organization']).default('user'),
});
export type ChecklistAnalyticsFilterSetInput = z.infer<typeof checklistAnalyticsFilterSetSchema>;
// PR 520: the dashboards of the analytics page. A person may keep several named dashboards (an empty name is the default "Main" one),
// each a list of widgets with a size and the source options the person picked for the card. `null` resets (user) or removes the default (organization).
export const ANALYTICS_WIDGET_IDS = ['kpi', 'levels', 'donut', 'trend', 'depts', 'weak', 'heat', 'people', 'map'] as const;
export const MAX_ANALYTICS_DASHBOARDS = 10;
export const analyticsWidgetOptionsSchema = z.record(z.string().max(20), z.union([z.string().max(40), z.array(z.string().max(40)).max(10)]))
  .refine((options) => Object.keys(options).length <= 6, { message: 'Too many options' });
export const analyticsWidgetSchema = z.object({ id: z.enum(ANALYTICS_WIDGET_IDS), size: z.enum(['S', 'M', 'L']), options: analyticsWidgetOptionsSchema.optional() }).strict();
export const analyticsDashboardSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,24}$/),
  name: z.string().trim().max(60),
  widgets: z.array(analyticsWidgetSchema).max(ANALYTICS_WIDGET_IDS.length)
    .refine((list) => new Set(list.map((widget) => widget.id)).size === list.length, { message: 'Duplicate widget' }),
}).strict();
export const checklistAnalyticsDashboardLayoutSchema = z.object({
  dashboards: z.array(analyticsDashboardSchema).min(1).max(MAX_ANALYTICS_DASHBOARDS)
    .refine((list) => new Set(list.map((dashboard) => dashboard.id)).size === list.length, { message: 'Duplicate dashboard' }).nullable(),
  current: z.string().regex(/^[a-z0-9-]{1,24}$/).optional(),
  scope: z.enum(['user', 'organization']).default('user'),
}).refine((body) => body.dashboards === null || body.current === undefined || body.dashboards.some((dashboard) => dashboard.id === body.current), { message: 'Unknown current dashboard', path: ['current'] });
export type ChecklistAnalyticsDashboardLayoutInput = z.infer<typeof checklistAnalyticsDashboardLayoutSchema>;
export const checklistAnalyticsEmployeesQuerySchema = z.object({ search: z.string().trim().max(120).optional() });

/** PR 515: search among the employees a folder can be opened to. */
export const checklistFolderShareCandidatesQuerySchema = z.object({ search: z.string().trim().max(100).optional() });
