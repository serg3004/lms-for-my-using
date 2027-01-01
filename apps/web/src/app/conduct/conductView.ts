import type { TFunction } from 'i18next';
import { firstMissingRequiredFeedback, isCustomFeedback, readFeedbackAnswers } from '@lms/shared/checklist-feedback';
import { getRequiredChecklistProgress } from '../../features/checklist-conduct/checklistCompletion.js';
import { submitChecklistSessionContext } from '../../shared/api/checklistSessions.js';
import type { ChecklistInstanceSummary, ChecklistSessionSummary } from '../../shared/api/types.js';
import { conductCriteria } from '../checklistConductOverview.js';
import { canCompleteSession, resolveConductStep, runMutation, type ConductData } from './conductModel.js';
import { transitionSession, type Action } from './transition.js';
import type { useConductState } from './useConductState.js';

export type ConductProps = {
  data: ConductData;
  onBack: () => void;
  onReload: () => Promise<void>;
  onMutate: (updater: (data: ConductData) => ConductData) => void;
  t: TFunction;
};

type State = ReturnType<typeof useConductState>;
type Checklist = NonNullable<ChecklistInstanceSummary['checklist']>;

/** What is still missing in the feedback at the end of the sheet. */
function feedbackState(session: ChecklistSessionSummary, checklist: Checklist, answers: State['drafts']['feedback']['answers']) {
  // PR 368: a sheet can switch the trailing feedback step off (older snapshots read as on).
  const enabled = checklist.feedbackEnabled !== false;
  const required = enabled && checklist.feedbackRequired === true;
  const custom = Boolean(session.feedback && isCustomFeedback(session.feedback.layout));
  const filled = session.feedback && isCustomFeedback(session.feedback.layout)
    ? !firstMissingRequiredFeedback(session.feedback.layout, readFeedbackAnswers(session))
    : Boolean(session.strengths?.trim() && session.developmentAreas?.trim());
  const saved = !custom || JSON.stringify(answers ?? {}) === JSON.stringify(readFeedbackAnswers(session));
  return { enabled, required, custom, filled, saved, allows: saved && (custom ? filled : !required || filled) };
}

function progressOf(data: ConductData, checklist: Checklist, state: State) {
  const { session, instance } = data;
  const items = checklist.items;
  const criteria = conductCriteria(items, instance.results, checklist.scoringMode);
  const { completedRequired, requiredCount } = getRequiredChecklistProgress(items, instance.results, checklist.scoringMode, state.voice.answerItemIds);
  const feedback = feedbackState(session, checklist, state.drafts.feedback.answers);
  // PR 330: on a checklist that allows finishing incomplete the client doesn't block Complete; the
  // server records the unanswered criteria as skipped.
  const allowFinishIncomplete = checklist.allowFinishIncomplete === true;
  return {
    items, criteria, completedRequired, requiredCount, feedback, allowFinishIncomplete,
    unanswered: criteria.filter((entry) => entry.state === 'unanswered'),
    canComplete: feedback.allows && canCompleteSession(session.status, allowFinishIncomplete, completedRequired, requiredCount),
  };
}

/** Everything the parts of the screen read and do, once the sheet of the session is known. */
export function conductView(props: ConductProps, state: State, checklist: Checklist) {
  const { data, onMutate, t } = props;
  const { session, instance } = data;
  const { steps, drafts, status } = state;
  const contextFields = [...(session.contextFieldsSnapshot ?? checklist.contextFields ?? [])].sort((a, b) => a.order - b.order);
  const progress = progressOf(data, checklist, state);
  const current = resolveConductStep(progress.items.length, steps.stepIndex, contextFields.length > 0, progress.feedback.enabled);
  const contextComplete = contextFields.every((field) => !field.required || Boolean(drafts.context[field.id]?.trim()));
  const fallbackMessage = t('checklistSessions.conduct.saveError', 'Unable to save.');
  const onConflict = () => status.setConflict(true);

  async function saveContextAndContinue(nextIndex: number) {
    await runMutation(
      async () => {
        const updated = await submitChecklistSessionContext(session.id, { values: drafts.context, version: session.version });
        onMutate((previous) => ({ ...previous, session: { ...previous.session, ...updated } }));
        steps.openStep(nextIndex);
      },
      { setBusy: status.setBusy, setError: status.setError, onConflict, fallbackMessage },
    );
  }
  async function navigateToStep(nextIndex: number) {
    if (status.navigationLocked) return;
    if (current.isContextStep && nextIndex !== current.boundedIndex) {
      if (contextComplete) await saveContextAndContinue(nextIndex);
      return;
    }
    steps.openStep(nextIndex);
  }
  return {
    ...props, ...state, ...progress, session, instance, checklist, contextFields, contextComplete, current, navigateToStep, onConflict,
    editable: session.status === 'in_progress',
    /** The number of a criterion among the steps: the general information takes the first one. */
    stepOf: (itemIndex: number) => itemIndex + (contextFields.length > 0 ? 1 : 0),
    transition: (action: Action) => transitionSession(session, action, { setBusy: status.setBusy, setError: status.setError, setGeoNotice: status.setGeoNotice, onConflict, onMutate, t }),
    updateSession: (updated: object) => onMutate((previous) => ({ ...previous, session: { ...previous.session, ...updated } })),
    updateInstance: (updated: ChecklistInstanceSummary) => onMutate((previous) => ({ ...previous, instance: updated })),
  };
}

export type ConductView = ReturnType<typeof conductView>;
