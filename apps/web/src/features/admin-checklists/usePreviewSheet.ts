import { useEffect, useState } from 'react';
import { collectFeedbackFields, isCustomFeedback, firstMissingRequiredFeedback, type FeedbackLayout, type FeedbackAnswerSetSnapshot } from '@lms/shared/checklist-feedback';
import { checklistNumbers } from '@lms/shared/checklist-numbering';

import { listChecklistAnswerSets } from '../../shared/api/checklists.js';
import type { ChecklistItemGroup, ChecklistItemSummary, ChecklistScaleLevel, ChecklistScoringMode, ContextField } from '../../shared/api/types.js';
import type { FeedbackDraft } from '../checklist-conduct/ChecklistConductFields.js';
import { computePreviewResult, previewUnfinishedItems, type PreviewAnswer } from './domain.js';

export type PreviewRules = {
  items: ChecklistItemSummary[]; groups: ChecklistItemGroup[]; contextFields: ContextField[];
  scoringMode: ChecklistScoringMode; scaleLevels: ChecklistScaleLevel[]; passThreshold: number;
  feedbackEnabled: boolean; feedbackRequired: boolean; allowSkipAll: boolean; feedbackLayout?: FeedbackLayout | null;
};

const emptyFeedback: FeedbackDraft = { strengths: '', developmentAreas: '', nextSteps: '' };

/** The feedback fields of the sheet's own layout; the lists of its choice fields are read from the server. */
function useFeedbackConfig(feedbackLayout: FeedbackLayout | null | undefined) {
  const [answerSets, setAnswerSets] = useState<Record<string, FeedbackAnswerSetSnapshot>>({});
  useEffect(() => {
    if (!feedbackLayout || !collectFeedbackFields(feedbackLayout).some((field) => field.kind === 'choice')) return;
    let active = true;
    void listChecklistAnswerSets().then((sets) => { if (active && Array.isArray(sets)) setAnswerSets(Object.fromEntries(sets.map((set) => [set.id, set]))); }).catch(() => {});
    return () => { active = false; };
  }, [feedbackLayout]);
  return feedbackLayout ? { layout: feedbackLayout, answerSets } : null;
}

function feedbackDone({ feedbackLayout, feedbackRequired }: PreviewRules, feedback: FeedbackDraft) {
  return isCustomFeedback(feedbackLayout)
    ? !firstMissingRequiredFeedback(feedbackLayout!, feedback.answers ?? {})
    : !feedbackRequired || Boolean(feedback.strengths.trim() && feedback.developmentAreas.trim());
}

/** What the typed answers give: the result and what still keeps the sheet from being finished. */
function previewOutcome(rules: PreviewRules, answers: Record<string, PreviewAnswer>, values: Record<string, string>, feedback: FeedbackDraft) {
  const { items, contextFields, scoringMode, scaleLevels, passThreshold, feedbackEnabled, allowSkipAll } = rules;
  const result = computePreviewResult(items, scoringMode, scaleLevels, answers, { passThreshold, allowSkipAll, answeredOnly: true });
  const complete = result.allAnswered && contextFields.every((field) => !field.required || values[field.id]?.trim())
    && (!feedbackEnabled || feedbackDone(rules, feedback));
  const unfinished = previewUnfinishedItems(items, scoringMode, scaleLevels, answers, allowSkipAll);
  const missingContext = contextFields.filter((field) => field.required && !values[field.id]?.trim());
  const feedbackMissing = feedbackEnabled && !feedbackDone(rules, feedback);
  return { result, complete, unfinished, missingContext, feedbackMissing };
}

/** The local draft of a preview pass: nothing of it is ever saved. */
export function usePreviewSheet(rules: PreviewRules) {
  const [answers, setAnswers] = useState<Record<string, PreviewAnswer>>({});
  const [values, setValues] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<FeedbackDraft>(emptyFeedback);
  const config = useFeedbackConfig(rules.feedbackLayout);
  const [resetKey, setResetKey] = useState(0);
  // PR 424: the result is shown only after "Finish", like the employee sees it; nothing is saved.
  const [finished, setFinished] = useState(false);
  const updateAnswer = (id: string, patch: PreviewAnswer) => setAnswers((previous) => ({ ...previous, [id]: { ...previous[id], ...patch } }));
  function reset() {
    setAnswers({}); setValues({}); setFeedback(emptyFeedback); setFinished(false); setResetKey((key) => key + 1);
  }
  return {
    answers, values, setValues, feedback, setFeedback, config, resetKey, finished, setFinished, updateAnswer, reset,
    numbering: checklistNumbers(rules.items, rules.groups),
    ...previewOutcome(rules, answers, values, feedback),
  };
}
