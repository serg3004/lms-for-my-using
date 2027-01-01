import type { TFunction } from 'i18next';
import { sanitizeAppearance, type Appearance } from '@lms/shared/checklist-appearance';
import type { FeedbackLayout } from '@lms/shared/checklist-feedback';
import type {
  ChecklistAccessMode,
  ChecklistGeolocationPolicy,
  ChecklistPreSessionVisibility,
  ChecklistScaleLevel,
  ChecklistScoringMode,
  ChecklistSummary,
} from '../../../shared/api/types.js';
import type { ChecklistInputMode } from '../../../shared/api/voicePolicy.js';
import { taskForm, type TaskForm } from '../../checklist-tasks/taskForm.js';
import { buildChecklistSettingsPayload, createDefaultScale } from '../domain.js';

type ModuleSettings = NonNullable<Parameters<typeof buildChecklistSettingsPayload>[0]['moduleSettings']>;

/** Everything the «Save» button writes, as the editor keeps it until then. */
export type SettingsDraft = {
  title: string;
  description: string;
  scoringMode: ChecklistScoringMode;
  passThreshold: number;
  requiresReview: boolean;
  scaleLevels: ChecklistScaleLevel[];
  defaultLocationCapturePolicy: ChecklistGeolocationPolicy | '';
  preSessionVisibility: ChecklistPreSessionVisibility;
  /** PR 397: per-sheet overrides of the organization module settings (geolocation is `defaultLocationCapturePolicy`). */
  moduleSettings: ModuleSettings;
  allowFinishIncomplete: boolean;
  forbidGalleryPhotos: boolean;
  dictationMode: ChecklistInputMode;
  voiceNotesMode: ChecklistInputMode;
  accessMode: ChecklistAccessMode;
  pinned: boolean;
  allowEditByAll: boolean;
  feedbackLayout: FeedbackLayout | null;
  appearance: Appearance | null;
  feedbackEnabled: boolean;
  feedbackRequired: boolean;
  allowSkipAll: boolean;
  showNumbering: boolean;
  showSheetPhotos: boolean;
  showPointsToLearner: boolean;
  signatureRequired: boolean;
  tasks: TaskForm;
};

function storedModuleSettings(checklist: ChecklistSummary): ModuleSettings {
  const stored = checklist.moduleSettings;
  return {
    thresholds: stored?.thresholds ?? null,
    resultColors: stored?.resultColors ?? null,
    feedbackVisibility: stored?.feedbackVisibility ?? null,
    observers: stored?.observers ?? null,
  };
}

function storedScoring(checklist: ChecklistSummary, t: TFunction) {
  return {
    title: checklist.title,
    description: checklist.description ?? '',
    scoringMode: checklist.scoringMode,
    passThreshold: checklist.passThreshold,
    requiresReview: checklist.requiresReview,
    // Defaults are system copy and follow the locale at creation time. Existing labels are authored
    // content, so changing the UI language must never rewrite them.
    scaleLevels: checklist.scaleLevels ?? createDefaultScale(t),
    defaultLocationCapturePolicy: checklist.defaultLocationCapturePolicy ?? ('' as const),
    preSessionVisibility: checklist.preSessionVisibility ?? ('structure_only' as const),
    moduleSettings: storedModuleSettings(checklist),
  };
}

function storedTaking(checklist: ChecklistSummary) {
  return {
    allowFinishIncomplete: checklist.allowFinishIncomplete ?? false,
    forbidGalleryPhotos: checklist.forbidGalleryPhotos ?? false,
    dictationMode: checklist.dictationMode ?? ('inherit' as const),
    voiceNotesMode: checklist.voiceNotesMode ?? ('inherit' as const),
    accessMode: checklist.accessMode ?? ('assigned' as const),
    pinned: checklist.pinned ?? false,
    allowEditByAll: checklist.allowEditByAll ?? true,
  };
}

function storedLook(checklist: ChecklistSummary) {
  return {
    feedbackLayout: checklist.feedbackLayout ?? null,
    appearance: sanitizeAppearance(checklist.appearance),
    feedbackEnabled: checklist.feedbackEnabled ?? true,
    feedbackRequired: checklist.feedbackRequired ?? false,
    allowSkipAll: checklist.allowSkipAll ?? false,
    showNumbering: checklist.showNumbering ?? true,
    showSheetPhotos: checklist.showSheetPhotos ?? true,
    showPointsToLearner: checklist.showPointsToLearner ?? false,
    signatureRequired: checklist.signatureRequired === true,
    tasks: taskForm(checklist),
  };
}

/** What is stored on the server: the start of the editor and what «Cancel» returns to. */
export function storedDraft(checklist: ChecklistSummary, t: TFunction): SettingsDraft {
  return { ...storedScoring(checklist, t), ...storedTaking(checklist), ...storedLook(checklist) };
}

export function draftPayload(draft: SettingsDraft, canManageEditAccess: boolean) {
  return buildChecklistSettingsPayload({ ...draft, allowEditByAll: canManageEditAccess ? draft.allowEditByAll : undefined });
}
