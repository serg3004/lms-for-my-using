import { useEffect, useState } from 'react';
import type { TFunction } from 'i18next';

import { ApiClientError } from '../../shared/apiClient.js';
import { apiErrorText } from '../../shared/apiValidationMessage.js';
import { archiveChecklistScale, copyChecklistScale, createChecklistScale, deleteChecklistScale, listChecklistScales, updateChecklistScale } from '../../shared/api/checklists.js';
import type { ChecklistScaleSummary } from '../../shared/api/types.js';
import { scaleDraftToInput, validateScaleDraft } from './domain.js';
import { newScaleEditor as newEditor, scaleEditorFor as editorFor, scaleDraftErrorText as draftErrorText, type ScaleEditorState as EditorState } from './ScaleEditor.js';

type Options = {
  open: boolean;
  startCreating: boolean;
  onChanged: () => void;
  onSaved?: (scale: ChecklistScaleSummary) => void;
  t: TFunction;
};

/** The list of scales and the scale being edited; it is read again each time the window opens. */
function useScaleState(open: boolean, startCreating: boolean) {
  const [scales, setScales] = useState<ChecklistScaleSummary[]>([]);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setEditor(startCreating ? newEditor() : null);
    listChecklistScales().then(setScales).catch(() => setScales([]));
  }, [open, startCreating]);

  async function reload() {
    const result = await listChecklistScales().catch(() => scales);
    setScales(result);
  }

  return { scales, editor, setEditor, error, setError, saving, setSaving, reload };
}

type ScaleState = ReturnType<typeof useScaleState>;

/** What the editor does with the scale: save it or make an editable copy. */
function editorOperations({ editor, setEditor, setError, setSaving, reload }: ScaleState, { onChanged, onSaved, t }: Options, failure: (e: unknown) => void) {
  async function saveEditor() {
    if (!editor || editor.readOnly) return;
    const invalid = validateScaleDraft(editor.name, editor.levels, editor);
    if (invalid) {
      setError(draftErrorText(invalid, t));
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const input = scaleDraftToInput(editor.name, editor.levels, editor);
      const saved = editor.scaleId ? await updateChecklistScale(editor.scaleId, input) : await createChecklistScale(input);
      setEditor(null);
      await reload();
      onChanged();
      onSaved?.(saved);
    } catch (e) {
      failure(e);
    } finally {
      setSaving(false);
    }
  }

  async function makeCopy() {
    if (!editor?.scaleId) return;
    setError(null);
    setSaving(true);
    try {
      const copy = await copyChecklistScale(editor.scaleId, t('admin.checklists.scaleManager.copyName', '{{name}} (copy)', { name: editor.name }));
      setEditor(editorFor(copy));
      await reload();
      onChanged();
    } catch (e) {
      failure(e);
    } finally {
      setSaving(false);
    }
  }

  return { saveEditor, makeCopy };
}

/** What the list does with a scale: delete or archive it. */
function listOperations({ setError, reload }: ScaleState, { onChanged, t }: Options, failure: (e: unknown) => void) {
  async function removeScale(scale: ChecklistScaleSummary) {
    setError(null);
    try {
      await deleteChecklistScale(scale.id);
      await reload();
      onChanged();
    } catch (e) {
      setError(e instanceof ApiClientError && e.status === 409
        ? t('admin.checklists.scaleManager.inUse', 'This scale is used by checklist criteria and cannot be deleted. Archive it instead.')
        : apiErrorText(e, t('admin.checklists.scaleManager.error', 'Unable to save the scale.')));
    }
  }

  async function archiveScale(scaleId: string) {
    setError(null);
    try {
      await archiveChecklistScale(scaleId);
      await reload();
      onChanged();
    } catch (e) {
      failure(e);
    }
  }

  return { removeScale, archiveScale };
}

export function useScaleManager(options: Options) {
  const state = useScaleState(options.open, options.startCreating);
  const failure = (e: unknown) => state.setError(apiErrorText(e, options.t('admin.checklists.scaleManager.error', 'Unable to save the scale.')));
  return { ...state, ...editorOperations(state, options, failure), ...listOperations(state, options, failure) };
}
