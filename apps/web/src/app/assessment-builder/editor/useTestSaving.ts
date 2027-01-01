import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiClientError, apiRequest } from '../../../shared/apiClient.js';
import type { EditorContent, EditorDocument } from '../editorModel.js';
import { saveErrors, testContent, type Action } from './testContent.js';
import type { useTestFields } from './useTestFields.js';

export const listPath = '/admin/assessments';
type Pending = { action: Action; content: EditorContent; document: EditorDocument };

/** What the server knows about the test: its state, the revision saves are checked against, and what came of the last one. */
function useSavedState(initial: EditorDocument | null) {
  const [revision, setRevision] = useState(initial?.assessment.updatedAt);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [status, setStatus] = useState(initial?.assessment.status ?? 'draft');
  const [unpublished, setUnpublished] = useState(Boolean(initial?.draft));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string[]>([]);
  const [conflict, setConflict] = useState(false); // PR 542: somebody saved the test after this page loaded
  const [pending, setPending] = useState<Pending | null>(null);
  const [copying, setCopying] = useState(false);
  return { revision, setRevision, savedAt, setSavedAt, status, setStatus, unpublished, setUnpublished, busy, setBusy, feedback, setFeedback, conflict, setConflict, pending, setPending, copying, setCopying };
}

/** Makes a copy of the saved test and opens it. */
async function copyTest(initial: EditorDocument | null, t: TFunction, setCopying: (on: boolean) => void, setFeedback: (messages: string[]) => void) {
  if (!initial) return;
  setCopying(true);
  try {
    const result = await apiRequest<{ id: string }>(`/assessments/${initial.assessment.id}/copy`, { method: 'POST' });
    window.location.assign(`${listPath}/${result.id}/edit`);
  } catch {
    setFeedback([t('admin.assessmentBuilder.list.copyError')]);
  } finally {
    setCopying(false);
  }
}

/** Saving, publishing, archiving and copying the test. */
export function useTestSaving(initial: EditorDocument | null, fields: ReturnType<typeof useTestFields>) {
  const { t } = useTranslation();
  const saved = useSavedState(initial);
  const { revision, status, setBusy, setFeedback, setConflict, setPending, setCopying } = saved;
  const content = testContent(t, fields, initial);
  const endpoint = initial ? `/assessments/${initial.assessment.id}/editor` : null;
  async function save(action: Action, payload: EditorContent, confirmPublished: boolean) {
    if (!endpoint || !revision) return;
    setBusy(true);
    try {
      const result = await apiRequest<{ updatedAt: string; status: string }>(endpoint, {
        method: 'PATCH', body: JSON.stringify({ revision, action, content: payload, confirmPublished }),
      });
      saved.setRevision(result.updatedAt);
      saved.setSavedAt(result.updatedAt);
      saved.setStatus(result.status);
      saved.setUnpublished(status === 'published' && (action === 'save' || action === 'archive'));
      fields.markSaved();
      setFeedback([]);
    } catch (error) {
      const stale = error instanceof ApiClientError && error.status === 409;
      setConflict(stale);
      setFeedback([t(`admin.assessmentBuilder.editor.${stale ? 'conflict' : 'saveError'}`)]);
    } finally {
      setBusy(false);
    }
  }
  /** A published test is changed only after the author has seen where it is used. */
  async function askToConfirm(url: string, action: Action, payload: EditorContent) {
    setBusy(true);
    try {
      const document = await apiRequest<EditorDocument>(url);
      if (document.assessment.updatedAt !== revision) {
        setConflict(true);
        setFeedback([t('admin.assessmentBuilder.editor.conflict')]);
        return;
      }
      setPending({ action, content: payload, document });
    } catch {
      setFeedback([t('admin.assessmentBuilder.editor.saveError')]);
    } finally {
      setBusy(false);
    }
  }
  async function requestSave(action: Action) {
    const errors = saveErrors(t, action, content, fields.questions, initial);
    setFeedback(errors);
    if (errors.length || !content || !endpoint) return;
    if (status !== 'published') await save(action, content, false);
    else await askToConfirm(endpoint, action, content);
  }
  return { ...saved, content, requestSave, save, copy: () => copyTest(initial, t, setCopying, setFeedback) };
}
