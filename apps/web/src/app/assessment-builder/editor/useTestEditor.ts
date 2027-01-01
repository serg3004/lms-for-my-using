import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiRequest } from '../../../shared/apiClient.js';
import type { PreviewDevice } from '../AssessmentEditorPreview.js';
import type { EditorDocument } from '../editorModel.js';
import { previewProblems, type PreviewProblem } from '../previewModel.js';
import { draftContent } from './testContent.js';
import { useLeaveGuard } from './useLeaveGuard.js';
import { useTestFields } from './useTestFields.js';
import { useTestSaving } from './useTestSaving.js';

// PR 619: the order follows the work: what the test is, how it looks, its questions, then the rules.
export const tabs = ['main', 'screens', 'questions', 'settings', 'feedback', 'preview', 'usage'] as const;
export type Tab = typeof tabs[number];

/** The question bank beside the questions. */
function useBankPanel(setBusy: (busy: boolean) => void) {
  const [bankOpen, setBankOpen] = useState(false);
  const [bankEntryId, setBankEntryId] = useState<string>();
  const [bankError, setBankError] = useState(false);
  const detachBank = (id: string) => {
    setBankError(false);
    setBusy(true);
    void apiRequest(`/questions/${id}/detach-bank`, { method: 'POST' }).then(() => window.location.reload(), () => {
      setBankError(true);
      setBusy(false);
    });
  };
  return { bankOpen, setBankOpen, bankEntryId, setBankEntryId, bankError, detachBank };
}

/** The open tab and what the preview shows. */
function useTestView(initialTab: Tab) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [preview, setPreview] = useState({ index: 0, run: 0 });
  const [device, setDevice] = useState<PreviewDevice>('desktop');
  const [openQuestion, setOpenQuestion] = useState<{ id: string; run: number } | null>(null);
  function startPreview(index: number) {
    setPreview((previous) => ({ index, run: previous.run + 1 }));
    setTab('preview');
  }
  function goToProblem(problem: PreviewProblem) {
    setTab(problem.tab);
    if (problem.questionId) setOpenQuestion({ id: problem.questionId, run: Date.now() });
  }
  return { tab, setTab, preview, device, setDevice, openQuestion, startPreview, goToProblem };
}

/** Everything the parts of the test editor work with. */
export function useTestEditor(initial: EditorDocument | null, initialTab: Tab, listLink: string) {
  const { t } = useTranslation();
  const fields = useTestFields(initial);
  const saving = useTestSaving(initial, fields);
  const view = useTestView(initialTab);
  const bank = useBankPanel(saving.setBusy);
  const bypassGuard = useLeaveGuard(fields.dirty, t('admin.assessmentBuilder.editor.leave'));
  return {
    initial, listLink, ...fields, ...saving, ...view, ...bank, bypassGuard,
    label: (key: string) => t(`admin.assessmentBuilder.editor.${key}`),
    previousLimits: initial?.draft?.settings ?? initial?.assessment,
    // The mode is fixed once the test is in a course or anyone has answered it: the server refuses the change, so the field says so.
    modeLocked: Boolean(initial && (initial.hasAttempts || initial.assessment.courseId || initial.placements.length)),
    previewContent: saving.content ?? draftContent(t, fields),
    previewIssues: previewProblems({ title: fields.form.title, settingsValid: Boolean(saving.content), questions: fields.questions, survey: fields.survey, bankSample: Boolean(initial?.assessment.bankSampleSize) }),
  };
}

export type TestEditorModel = ReturnType<typeof useTestEditor>;
