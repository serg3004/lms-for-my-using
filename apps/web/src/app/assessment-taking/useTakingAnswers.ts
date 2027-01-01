import { recordAssessmentAnswer } from '../../shared/api/assessments.js';
import type { useAssessmentDraft } from './draft.js';
import { buildAssessmentAnswers, getAssessmentSubmitErrorKey, isQuestionAnswered, selectedIds, TIMED_OUT, type QuestionWithOptions, type SelectedAnswers } from './model.js';
import type { TakingState } from './useTakingState.js';

/** Answering, marking for return and checking one answer where the test does that. */
export function takingAnswers(s: TakingState, draft: ReturnType<typeof useAssessmentDraft>) {
  const { preview, selected, marked, attemptId, t } = s;
  function changeAnswer(questionId: string, value: SelectedAnswers[string]) {
    s.setSelected((previous) => ({ ...previous, [questionId]: value }));
    if (!preview) draft.change(questionId, value);
  }
  function toggleMarked(questionId: string) {
    const next = marked.includes(questionId) ? marked.filter((id) => id !== questionId) : [...marked, questionId];
    s.setMarked(next);
    if (!attemptId) return;
    try {
      if (next.length) localStorage.setItem(`assessment-marked:${attemptId}`, JSON.stringify(next));
      else localStorage.removeItem(`assessment-marked:${attemptId}`);
    } catch {
      // Markers are still available until the page is closed.
    }
  }
  function selectMultiple(questionId: string, optionId: string, checked: boolean) {
    const current = selectedIds(selected[questionId]);
    changeAnswer(questionId, checked ? [...current, optionId] : current.filter((id) => id !== optionId));
  }
  const cannotCheck = (question: QuestionWithOptions, timedOut: boolean) => s.checking || !!s.recorded[question.id] || !s.sessionReady
    || (!preview && !attemptId) || (!timedOut && !isQuestionAnswered(question, selected[question.id]));
  async function checkAnswer(question: QuestionWithOptions, timedOut = false) {
    if (cannotCheck(question, timedOut)) return;
    s.setChecking(true);
    s.setSubmitState({ status: 'idle' });
    try {
      const given = timedOut ? { ...selected, [question.id]: TIMED_OUT } : selected;
      const result = preview
        ? await preview.recordAnswer(question, given)
        : await recordAssessmentAnswer(s.assessmentId, attemptId!, buildAssessmentAnswers([question], given)[0], s.token);
      s.setRecorded((previous) => ({ ...previous, [question.id]: result }));
      draft.acknowledge(question.id);
      const answer = result.answer;
      s.setSelected((previous) => ({ ...previous, [question.id]: answer.timedOut ? TIMED_OUT : answer.response ?? answer.selectedOptionIds ?? answer.selectedOptionId ?? '' }));
      // Without a verdict to read there is nothing to stay for once the time is out.
      const total = s.loadState.status === 'loaded' ? s.loadState.data.questions.length : 1;
      if (answer.timedOut && result.isCorrect === undefined) s.setCurrentIndex((index) => Math.min(total - 1, index + 1));
    } catch (error) {
      s.setSubmitState({ status: 'error', message: t(!preview && error instanceof TypeError
        ? 'assessments.saveInterrupted' : getAssessmentSubmitErrorKey(error)) });
    } finally {
      s.setChecking(false);
    }
  }
  return { changeAnswer, toggleMarked, selectMultiple, checkAnswer };
}
