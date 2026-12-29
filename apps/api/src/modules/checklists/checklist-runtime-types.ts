import type { Prisma } from '@prisma/client';
import type { Appearance } from '@lms/shared/checklist-appearance';

import type { FeedbackAnswerSetSnapshot, FeedbackLayout } from './checklist-feedback-layout.js';
import type { ItemAnswerFields } from './checklist-item-fields.js';
import type { ContextField, ScaleLevel } from './checklists.schemas.js';

/** The frozen (or live) copy of a sheet that a check is filled in against. */
export type ChecklistSnapshotItemScale = {
  id: string;
  name: string;
  // `color` is frozen with the levels (PR 369б); snapshots taken earlier have none and read as the default.
  levels: Array<{ value: number; label: string; score: number; color?: string }>;
};
export type ChecklistSnapshotItemGroup = { id: string; checklistId: string; title: string; order: number };
export type ChecklistSnapshotItem = {
  id: string;
  checklistId: string;
  order: number;
  text: string;
  points: number;
  isRequired: boolean;
  photoRequired: boolean;
  // Optional: snapshots taken before PR 290 don't have these — every reader falls back to the
  // pre-PR-290 defaults (weight 1, not skippable) rather than throwing on old in-flight instances.
  weight?: number;
  allowSkip?: boolean;
  autoSkipUnanswered?: boolean;
  // PR 293: raw FK plus the resolved scale payload as it looked at snapshot time -- both optional
  // since snapshots taken before PR 293 (and any item that never referenced a scale) have neither.
  // Readers must use `scale` (the immutable copy), never re-resolve `scaleId` against the live
  // ChecklistScale table, or an edited/archived scale would silently change a historical instance.
  scaleId?: string | null;
  scale?: ChecklistSnapshotItemScale | null;
  groupId?: string | null;
  // PR 415 -- optional: older snapshots have none and read as "description off, no explanation rule".
  description?: string | null;
  descriptionEnabled?: boolean;
  noteRule?: string;
  noteAnswers?: Prisma.JsonValue | null;
  noteRequired?: boolean;
} & ItemAnswerFields; // plan 28.11 (9)
export type ChecklistRuntime = {
  id: string;
  organizationId: string;
  title: string;
  description: string | null;
  status: string;
  scoringMode: string;
  passThreshold: number;
  scaleLevels: ScaleLevel[] | null;
  requiresReview: boolean;
  // PR 296 observation-sheet builder settings -- optional because a snapshot built before this PR
  // never had them; new snapshots freeze them here so a later edit to the live checklist can't
  // retroactively change what an already-assigned instance's observer sees, same as scaleLevels.
  contextFields?: ContextField[] | null;
  defaultLocationCapturePolicy?: string | null;
  preSessionVisibility?: string;
  // PR 330 -- optional for the same reason: older snapshots never had them and read as false.
  allowFinishIncomplete?: boolean;
  forbidGalleryPhotos?: boolean;
  // PR 368 -- optional too: older snapshots read as feedback on, optional, no sheet-level skip.
  feedbackEnabled?: boolean;
  feedbackRequired?: boolean;
  // PR 405 -- optional: older snapshots read as the classic three text fields. The answer sets are the
  // options of the choice fields as they were when the instance was assigned.
  feedbackLayout?: FeedbackLayout | null;
  feedbackAnswerSets?: Record<string, FeedbackAnswerSetSnapshot>;
  // PR 422 -- optional: older snapshots read as the standard look.
  appearance?: Appearance | null;
  allowSkipAll?: boolean;
  showNumbering?: boolean;
  showPointsToLearner?: boolean;
  signatureRequired?: boolean;
  taskOnFail?: boolean; taskDueDays?: number; taskAssigneeId?: string | null; // plan 28.11 (6)
  remedialLongreadId?: string | null; remedialDueDays?: number; remedialRecheck?: boolean; // plan 28.11 (1)
  itemGroups?: ChecklistSnapshotItemGroup[];
  items: ChecklistSnapshotItem[];
};
