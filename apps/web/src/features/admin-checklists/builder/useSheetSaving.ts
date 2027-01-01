import { useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { ApiClientError } from '../../../shared/apiClient.js';
import { apiErrorText, describeDetails } from '../../../shared/apiValidationMessage.js';
import { updateChecklist } from '../../../shared/api/checklists.js';
import type { ChecklistSummary } from '../../../shared/api/types.js';
import type { BuilderTab } from '../ChecklistBuilderTabs.js';
import { feedbackFieldLabel, feedbackFocusId, feedbackPrecheck } from '../checklistErrorTargets.js';
import type { SaveState } from '../domain.js';
import { draftPayload, storedDraft, type SettingsDraft } from './settingsDraft.js';

/** PR 435: the fields of the «Main» tab; a failed save naming any other field belongs to «Settings». */
const MAIN_TAB_FIELDS = new Set(['title', 'description', 'appearance', 'feedbackLayout']);
const FIELD_INPUT_IDS: Record<string, string> = { title: 'checklist-title', description: 'checklist-description', passThreshold: 'checklist-threshold', accessMode: 'checklist-access-mode', preSessionVisibility: 'checklist-pre-session-visibility' };

export type SheetSavingInput = {
  checklist: ChecklistSummary;
  draft: SettingsDraft;
  canManageEditAccess: boolean;
  tabs: { changeTab: (tab: BuilderTab) => void };
  onReload: () => Promise<void>;
  t: TFunction;
};

const inputOf = (draft: SettingsDraft, path: string) => feedbackFocusId(draft.feedbackLayout, path.split('.')) ?? FIELD_INPUT_IDS[path.split('.')[0] ?? ''] ?? '';
const focusLater = (id: string) => window.setTimeout(() => document.getElementById(id)?.focus(), 0);

/** PR 454: remembers which tab and control a failed save complained about, so the message can lead the author there. */
function useErrorField({ draft, tabs }: SheetSavingInput) {
  /** The tab whose field the last failed save complained about (marked with "!"), and the field itself. */
  const [errorTab, setErrorTab] = useState<BuilderTab | null>(null);
  const errorField = useRef<string | null>(null);
  function markErrorField(path: string | undefined) {
    errorField.current = path ?? null;
    const top = path?.split('.')[0];
    setErrorTab(top ? (MAIN_TAB_FIELDS.has(top) ? 'main' : 'settings') : null);
    if (path) focusLater(inputOf(draft, path));
  }
  function goToErrorField() {
    if (!errorTab) return;
    tabs.changeTab(errorTab);
    focusLater(inputOf(draft, errorField.current ?? ''));
  }
  return { errorTab, setErrorTab, markErrorField, goToErrorField };
}

function settingsErrorMessage(error: unknown, draft: SettingsDraft, t: TFunction) {
  return error instanceof ApiClientError && error.status === 409
    ? t('admin.checklists.pinnedLimit', 'Eight checklists are already pinned. Unpin one of them in its settings, then try again.')
    : apiErrorText(error, t('admin.checklists.saveError', 'Unable to save checklist.'), feedbackFieldLabel(draft.feedbackLayout));
}

/** The state of saving and what is stored on the server by now. */
function useSaveState({ checklist, canManageEditAccess, t }: SheetSavingInput) {
  const [saveState, setSaveState] = useState<SaveState>({ status: 'idle' });
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(draftPayload(storedDraft(checklist, t), canManageEditAccess)));
  /** PR 417: where a failed save shows its error: next to the Save button, or in the top bar next to Publish. */
  const [headerError, setHeaderError] = useState<string | null>(null);
  return { saveState, setSaveState, savedAt, setSavedAt, savedSnapshot, setSavedSnapshot, headerError, setHeaderError };
}

export function useSheetSaving(input: SheetSavingInput) {
  const { checklist, draft, canManageEditAccess, onReload, t } = input;
  const state = useSaveState(input);
  const field = useErrorField(input);
  const { setSaveState, setHeaderError, setSavedSnapshot, setSavedAt } = state;
  const payload = draftPayload(draft, canManageEditAccess);
  const hasUnsavedChanges = JSON.stringify(payload) !== state.savedSnapshot;

  function showError(origin: 'form' | 'header', message: string) {
    if (origin === 'header') { setSaveState({ status: 'idle' }); setHeaderError(message); } else setSaveState({ status: 'error', message });
  }
  async function saveSettings(origin: 'form' | 'header' = 'form'): Promise<boolean> {
    setSaveState({ status: 'saving' });
    setHeaderError(null);
    field.setErrorTab(null);
    const missing = feedbackPrecheck(draft.feedbackLayout);
    if (missing.length > 0) {
      field.markErrorField(missing[0]!.field);
      showError(origin, describeDetails(missing, feedbackFieldLabel(draft.feedbackLayout)));
      return false;
    }
    try {
      await updateChecklist(checklist.id, payload);
      setSavedSnapshot(JSON.stringify(payload));
      setSaveState({ status: 'idle' });
      setSavedAt(new Date());
      await onReload();
      return true;
    } catch (error) {
      field.markErrorField(error instanceof ApiClientError ? error.details.find((detail) => detail.field)?.field : undefined);
      showError(origin, settingsErrorMessage(error, draft, t));
      return false;
    }
  }
  /** PR 417: unsaved settings travel in the same request as the status, so the sheet is never published with old settings. */
  async function publish(canEdit: boolean) {
    setHeaderError(null);
    const withSettings = hasUnsavedChanges && canEdit;
    try {
      await updateChecklist(checklist.id, withSettings ? { ...payload, status: 'published' } : { status: 'published' });
      if (withSettings) setSavedSnapshot(JSON.stringify(payload));
      await onReload();
    } catch (error) {
      setHeaderError(error instanceof ApiClientError && error.status === 409 ? settingsErrorMessage(error, draft, t) : apiErrorText(error, t('admin.checklists.publishError', 'Unable to publish checklist.'), feedbackFieldLabel(draft.feedbackLayout)));
    }
  }
  return { ...state, errorTab: field.errorTab, goToErrorField: field.goToErrorField, hasUnsavedChanges, saveSettings, publish };
}
