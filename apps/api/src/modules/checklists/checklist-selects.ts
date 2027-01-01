import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { type ManagerPerformanceBand } from './checklist-performance-band.js';
import { sheetPhotosInclude } from './checklist-sheet-photos.js';
import { SHEET_OVERRIDES_SELECT } from './checklist-settings-overrides.js';
import { SIGNATURE_SELECT } from './checklist-signature.js';
import { ITEM_ANSWER_SELECT } from './checklist-item-fields.js';
import { TASK_SELECT } from './checklist-task-settings.js';
import type { ChecklistRuntime, ChecklistSnapshotItemScale } from './checklist-runtime-types.js';

export const CHECKLIST_SNAPSHOT_VERSION = 1;

/**
 * Exported so callers (e.g. ChecklistSessionService.bulkCreate) can distinguish this specific,
 * per-recipient-skippable conflict from every other BadRequestException assignChecklist can
 * throw (e.g. "checklist is not published"), which are request-level validation failures that
 * must abort the whole batch, not silently skip every recipient.
 */
export const ACTIVE_INSTANCE_STATUSES = ['assigned', 'in_progress', 'submitted'] as const;

/** PR 354: how many free checklists can be pinned to the learner pages at once (matches the prototype). */
export const MAX_PINNED_CHECKLISTS = 8;

export const PINNED_LIMIT_MESSAGE = `At most ${MAX_PINNED_CHECKLISTS} checklists can be pinned. Unpin another checklist first.`;

export const ACTIVE_ASSIGNMENT_CONFLICT_MESSAGE = 'This user already has an active assignment for this checklist';

export type AnalyticsRow = {
  status: string;
  scheduledAt: Date | null;
  self: boolean;
  instance: { userId: string; checklistId: string; status: string; percentage: number; passed: boolean; scored: boolean };
};

export type ManagerAnalyticsEmployeeRow = {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  department: string | null;
  departmentId: string | null;
  sessionsCount: number;
  completedCount: number;
  averagePercentage: number | null;
  trend: 'up' | 'down' | 'flat' | null;
  /** PR 350: band of the employee's average against the thresholds; null without a completed scored session. */
  performance: ManagerPerformanceBand | null;
  lastSessionAt: string | null;
};

export type ManagerAnalyticsManagerRow = {
  managerId: string | null;
  name: string | null;
  employeesCount: number;
  completedCount: number;
  averagePercentage: number | null;
};

export type ManagerAnalyticsDepartmentRow = {
  departmentId: string;
  name: string;
  employeesCount: number;
  sessionsCount: number;
  completedCount: number;
  averagePercentage: number | null;
  noCompletionCount: number;
};

export const checklistSelect = {
  id: true,
  organizationId: true,
  title: true,
  description: true,
  status: true,
  scoringMode: true,
  passThreshold: true,
  scaleLevels: true,
  requiresReview: true,
  // PR 296 observation-sheet builder settings.
  contextFields: true,
  defaultLocationCapturePolicy: true,
  preSessionVisibility: true,
  allowFinishIncomplete: true,
  forbidGalleryPhotos: true,
  dictationMode: true,
  voiceNotesMode: true,
  feedbackEnabled: true,
  feedbackRequired: true,
  feedbackLayout: true,
  appearance: true,
  allowSkipAll: true,
  showNumbering: true,
  showPointsToLearner: true,
  signatureRequired: true,
  ...TASK_SELECT,
  showSheetPhotos: true,
  accessMode: true,
  pinned: true,
  allowEditByAll: true,
  coverUpdatedAt: true,
  folderId: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const checklistWithGroupsSelect = {
  ...checklistSelect,
  itemGroups: {
    orderBy: { order: 'asc' as const },
    select: { id: true, checklistId: true, title: true, order: true },
  },
  // PR 421: extra pictures (id, caption, order, updatedAt only).
  photos: sheetPhotosInclude,
} as const;

export const checklistWithItemsSelect = {
  ...checklistWithGroupsSelect,
  items: {
    where: { deletedAt: null },
    orderBy: { order: 'asc' as const },
    select: {
      id: true,
      checklistId: true,
      order: true,
      text: true,
      points: true,
      isRequired: true,
      photoRequired: true,
      weight: true,
      allowSkip: true,
      autoSkipUnanswered: true,
      scaleId: true,
      description: true,
      descriptionEnabled: true,
      noteRule: true,
      noteAnswers: true,
      noteRequired: true,
      ...ITEM_ANSWER_SELECT,
      groupId: true,
    },
  },
} as const;

/** PR 397: staff-facing reads also carry the sheet's module-settings overrides; the learner-facing instance select does not. */
export const staffChecklistSelect = { ...checklistWithItemsSelect, ...SHEET_OVERRIDES_SELECT } as const;

export const instanceSelect = {
  id: true,
  organizationId: true,
  checklistId: true,
  userId: true,
  // PR 468: a pass through the public link has no account; the sheet's people see it as "Guest: name".
  guestName: true,
  user: { select: { email: true } },
  assignedBy: true,
  reviewerId: true,
  reviewAssignedAt: true,
  reviewAssignedBy: true,
  status: true,
  totalScore: true,
  maxScore: true,
  percentage: true,
  passed: true,
  scored: true,
  dueAt: true,
  submittedAt: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const instanceWithResultsSelect = {
  ...instanceSelect,
  checklist: { select: checklistWithItemsSelect },
  ...SIGNATURE_SELECT,
  results: {
    select: {
      id: true,
      itemId: true,
      checked: true,
      scaleLevel: true,
      numberValue: true,
      points: true,
      photoUrl: true,
      photoFileName: true,
      comment: true,
      answerState: true,
      reviewStatus: true,
      reviewComment: true,
      reviewedBy: true,
      reviewedAt: true,
    },
  },
} as const;

export const instanceWithSnapshotSelect = {
  ...instanceWithResultsSelect,
  templateSnapshot: true,
  snapshotVersion: true,
} as const;

export type ItemScaleRef = { scale?: ChecklistSnapshotItemScale | null; answerKind?: string | null };

export type ScoringItem = ItemScaleRef & { id: string; points: number; isRequired: boolean; weight?: number };

export type CompletionItem = ItemScaleRef & { id: string; isRequired: boolean; photoRequired: boolean; autoSkipUnanswered?: boolean; noteRule?: string; noteAnswers?: unknown; noteRequired?: boolean };

export type CompletionResult = {
  itemId: string;
  checked: boolean;
  scaleLevel: number | null;
  numberValue?: number | null;
  points?: number;
  photoObjectKey: string | null;
  reviewStatus: string;
  answerState?: string;
  comment?: string | null;
  /** PR 510: the criterion has a voice recording, which counts as the explanation of the answer. */
  hasVoice?: boolean;
};

export type ChecklistTemplateSnapshot = {
  version: typeof CHECKLIST_SNAPSHOT_VERSION;
  checklist: ChecklistRuntime;
};

export type SnapshotInstance = Prisma.ChecklistInstanceGetPayload<{ select: typeof instanceWithSnapshotSelect }>;

export type SnapshotRuntimeRef = {
  checklistId: string;
  templateSnapshot?: Prisma.JsonValue | null;
  snapshotVersion?: number | null;
};

export type WritableInstance = {
  session?: { observerId: string; deletedAt: Date | null } | null;
  id: string;
  userId: string;
  status: string;
  dueAt: Date | null;
};

/** PR 368: a required feedback section only makes sense while the feedback section is shown. */
export function assertFeedbackSettingsConsistent(feedbackEnabled: boolean, feedbackRequired: boolean) {
  if (feedbackRequired && !feedbackEnabled) {
    throw new BadRequestException('feedbackRequired needs feedbackEnabled to also be true');
  }
}
