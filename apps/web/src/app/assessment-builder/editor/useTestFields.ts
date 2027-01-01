import { useReducer, useState } from 'react';
import type { AssessmentPolicy } from '@lms/shared/assessment-policy';
import type { AssessmentPresentation } from '@lms/shared/assessment-presentation';
import { savedRemedial } from '../../../features/remediation/remedial.js';
import type { EditorDocument } from '../editorModel.js';
import { assessmentFormReducer, assessmentToForm, emptyAssessmentForm } from '../model.js';

/** PR 584: a new test counts the best attempt; saved tests keep their own setting. */
const startPolicy = (initial: EditorDocument | null): AssessmentPolicy => initial?.draft?.settings.policy ?? initial?.assessment.policy ?? (initial ? {} : { attemptPolicy: 'best' });
const startPresentation = (initial: EditorDocument | null): AssessmentPresentation | undefined =>
  initial ? initial.draft?.settings.presentation ?? initial.assessment.presentation ?? undefined : { titleScreen: true };

/** What the author fills in, and whether it differs from what is saved. */
export function useTestFields(initial: EditorDocument | null) {
  const [form, dispatch] = useReducer(assessmentFormReducer, initial, (document) => document
    ? assessmentToForm({ ...document.assessment, ...document.draft?.settings })
    : emptyAssessmentForm());
  const [questions, setQuestions] = useState(initial?.draft?.questions ?? initial?.questions ?? []);
  const [policy, setPolicy] = useState<AssessmentPolicy>(() => startPolicy(initial));
  const [material, setMaterial] = useState(initial?.draft?.settings.material === undefined ? initial?.assessment.material : initial.draft.settings.material);
  const [presentation, setPresentation] = useState<AssessmentPresentation | undefined>(() => startPresentation(initial));
  const [remedial, setRemedial] = useState(() => savedRemedial(initial));
  const [baseline, setBaseline] = useState(() => JSON.stringify({ form, questions, policy, material, presentation, remedial }));
  const [placementDirty, setPlacementDirty] = useState(false);
  const snapshot = JSON.stringify({ form, questions, policy, material, presentation, remedial });
  function change(field: keyof typeof form, value: string | boolean) {
    dispatch({ type: 'change', field, value });
  }
  function changeMode(mode: 'graded' | 'survey') {
    change('mode', mode);
    if (mode !== 'survey') return;
    // A survey keeps one answer per employee by default and has no timer, correct answers, feedback or pass window.
    if (!form.maxAttempts.trim()) change('maxAttempts', '1');
    change('timeLimitMinutes', '');
    change('showCorrectAnswers', false);
    setPolicy({});
  }
  return {
    form, change, changeMode, questions, setQuestions, policy, setPolicy, material, setMaterial, presentation, setPresentation, remedial, setRemedial, setPlacementDirty,
    survey: form.mode === 'survey',
    dirty: snapshot !== baseline || placementDirty,
    markSaved: () => setBaseline(snapshot),
  };
}
