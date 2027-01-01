import { richTextSchema } from '@lms/shared/rich-text';
import { FOLDER_COLORS } from '@lms/shared/constants/folder-colors';
import { APPEARANCE_MARKUP_LIMIT, sanitizeAppearance } from '@lms/shared/checklist-appearance';
import { z } from 'zod';
import { UserRole } from '@prisma/client';
import { taskSettingsShape } from './checklist-answer.schemas.js';
import { feedbackLayoutSchema } from './checklist-feedback-layout.js';
import { highlightColorSchema, checklistStatusSchema, checklistScoringModeSchema, checklistInputModeSchema, checklistGeolocationPolicySchema, checklistPreSessionVisibilitySchema, checklistAccessModeSchema, contextFieldSchema, scaleLevelSchema } from './checklist-fields.schemas.js';

// Requests about a sheet itself: its list, folders, creation from scratch or a template, settings and lifecycle.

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
  signatureRequired: z.boolean().default(false), ...z.object(taskSettingsShape).partial().shape,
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
    signatureRequired: z.boolean(), ...taskSettingsShape,
    accessMode: checklistAccessModeSchema,
    pinned: z.boolean(),
    allowEditByAll: z.boolean(),
    // PR 395: move the sheet into a folder; null = back to the root.
    folderId: z.guid().nullable(),
    moduleSettings: checklistModuleSettingsSchema,
  })
  .partial();
export type UpdateChecklistInput = z.infer<typeof updateChecklistSchema>;

/** PR 515: search among the employees a folder can be opened to. */
export const checklistFolderShareCandidatesQuerySchema = z.object({ search: z.string().trim().max(100).optional() });
