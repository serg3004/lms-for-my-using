import type { ChecklistGeolocationPolicy, ChecklistPreSessionVisibility, Prisma } from '@prisma/client';

import type { ModuleSettingsOverridesView } from './checklist-settings-overrides.js';
import type { ItemAnswerFields } from './checklist-item-fields.js';

export type PayloadItem = {
  groupIndex: number | null; order: number; text: string; points: number; isRequired: boolean; photoRequired: boolean;
  weight: number | null; allowSkip: boolean; autoSkipUnanswered: boolean; scaleId: string | null;
  // PR 415 -- optional: templates saved earlier have none.
  description?: string | null; descriptionEnabled?: boolean; noteRule?: string; noteAnswers?: Prisma.JsonValue | null; noteRequired?: boolean;
} & ItemAnswerFields;
/** Frozen copy of a checklist: settings, groups and criteria. Never references the source row. */
export type ChecklistTemplatePayload = {
  scoringMode: 'sum_points' | 'all_required' | 'scale' | 'none';
  passThreshold: number;
  scaleLevels: Prisma.JsonValue | null;
  requiresReview: boolean;
  contextFields: Prisma.JsonValue | null;
  defaultLocationCapturePolicy: ChecklistGeolocationPolicy | null;
  preSessionVisibility: ChecklistPreSessionVisibility;
  allowFinishIncomplete: boolean;
  forbidGalleryPhotos: boolean;
  // PR 368: templates saved before it have no such keys and read as the defaults.
  feedbackEnabled?: boolean;
  feedbackRequired?: boolean;
  // PR 405: configurable feedback section; templates saved before it have none (= the classic three fields).
  feedbackLayout?: Prisma.JsonValue | null;
  allowSkipAll?: boolean;
  // PR 422: block appearance by kind; templates saved before it have none (= the standard look).
  appearance?: Prisma.JsonValue | null;
  showNumbering?: boolean;
  showPointsToLearner?: boolean;
  signatureRequired?: boolean; taskOnFail?: boolean; taskDueDays?: number; taskAssigneeId?: string | null; remedialLongreadId?: string | null; remedialDueDays?: number; remedialRecheck?: boolean;
  showSheetPhotos?: boolean;
  // PR 397: per-sheet module-settings overrides; templates saved before it have none (= as in the organization).
  moduleSettings?: ModuleSettingsOverridesView;
  groups: Array<{ title: string; order: number }>;
  items: PayloadItem[];
};
