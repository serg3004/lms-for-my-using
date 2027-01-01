import { useEffect, useRef } from 'react';
import { restoredRecords } from '../../features/assessment-game/GameBar.js';
import type { useAssessmentDraft } from './draft.js';
import { computeSecondsLeft, getAssessmentSubmitErrorKey, isQuestionAnswered, supportsTakingQuestion, TIMED_OUT, type QuestionWithOptions } from './model.js';
import type { LearnerAssessmentTakingData } from './types.js';
import type { TakingState } from './useTakingState.js';

type Attempt = NonNullable<LearnerAssessmentTakingData['startedAttempt']>;
type Draft = ReturnType<typeof useAssessmentDraft>;
type Setters = Pick<TakingState, 'setSelected' | 'setRecorded' | 'setCurrentIndex' | 'setAttemptId' | 'setDeadline' | 'setSecondsLeft' | 'setExpired' | 'setMarked' | 'setTimerError' | 'setSessionReady'>;
type Resume = { questions: QuestionWithOptions[]; locked: boolean; limit: number | null | undefined; restore: Draft['restore'] };

function storedMarks(attemptId: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(`assessment-marked:${attemptId}`) ?? '[]') as string[];
  } catch {
    return [];
  }
}

/** Puts back what was answered before: the locked answers of the server and the unsaved ones of this browser. */
function restoreAnswers(set: Setters, attempt: Attempt, questions: QuestionWithOptions[], locked: boolean, local: TakingState['selected']) {
  const answers = attempt.lockedAnswers ?? [];
  const restored = Object.fromEntries(answers.map((answer) => [answer.questionId, answer.timedOut ? TIMED_OUT : answer.response ?? answer.selectedOptionIds ?? answer.selectedOptionId ?? '']));
  set.setSelected(locked ? { ...local, ...restored } : { ...restored, ...local });
  if (locked) {
    set.setRecorded(restoredRecords(answers, attempt.marks));
    set.setCurrentIndex(Math.min(answers.length, questions.length - 1));
    return;
  }
  const first = questions.findIndex((question) => !isQuestionAnswered(question, (local[question.id] ?? restored[question.id])));
  set.setCurrentIndex(first < 0 ? questions.length - 1 : first);
}

/** Takes up the started attempt: its clock, marks and answers. */
function resumeAttempt(set: Setters, attempt: Attempt, { questions, locked, limit, restore }: Resume) {
  set.setAttemptId(attempt.id);
  const serverNow = attempt.serverNow ? Date.parse(attempt.serverNow) : Date.now();
  set.setDeadline(limit ? Date.now() + Date.parse(attempt.startedAt) + limit * 60_000 - serverNow : null);
  set.setSecondsLeft(limit ? computeSecondsLeft(attempt.startedAt, limit, serverNow) : null);
  if (attempt.status === 'completed' && limit) {
    set.setExpired(true);
    return;
  }
  set.setMarked(storedMarks(attempt.id));
  restoreAnswers(set, attempt, questions, locked, restore(attempt.id));
  set.setTimerError(null);
  set.setSessionReady(true);
}

/** Starts the session once the test is loaded. */
export function useTakingSession(s: TakingState, draft: Draft, locked: boolean) {
  const { loadState, preview, titleAccepted, assessmentId, token, t, startRetry } = s;
  const { setSelected, setRecorded, setCurrentIndex, setAttemptId, setDeadline, setSecondsLeft, setExpired, setMarked, setTimerError, setSessionReady } = s;
  const questions = loadState.status === 'loaded' ? loadState.data.questions : undefined;
  const restoreDraft = useRef(draft.restore);
  useEffect(() => {
    if (!questions?.length || questions.some((question) => !supportsTakingQuestion(question)) || loadState.status !== 'loaded') return;
    const { assessment, startedAttempt } = loadState.data;
    const limit = assessment.timeLimitMinutes;
    if (preview) {
      if (assessment.presentation?.titleScreen && !titleAccepted && !preview.startIndex) return;
      setSecondsLeft(limit ? limit * 60 : null);
      setSessionReady(true);
      return;
    }
    setSessionReady(false);
    if (!startedAttempt) return;
    const set = { setSelected, setRecorded, setCurrentIndex, setAttemptId, setDeadline, setSecondsLeft, setExpired, setMarked, setTimerError, setSessionReady };
    try {
      resumeAttempt(set, startedAttempt, { questions, locked, limit, restore: restoreDraft.current });
    } catch (error) {
      setTimerError(t(getAssessmentSubmitErrorKey(error)));
    }
  }, [loadState, questions, locked, assessmentId, token, preview, t, startRetry, titleAccepted,
    setSelected, setRecorded, setCurrentIndex, setAttemptId, setDeadline, setSecondsLeft, setExpired, setMarked, setTimerError, setSessionReady]);
}
