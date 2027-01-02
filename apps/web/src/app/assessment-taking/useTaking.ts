import type { FormEvent } from 'react';
import { requiresLockedAnswers } from '@lms/shared/assessment-policy';
import { useAssessmentDraft } from './draft.js';
import { submitAttempt } from './submitAttempt.js';
import { takingAnswers } from './useTakingAnswers.js';
import { useTakingSession } from './useTakingSession.js';
import { EMPTY_QUESTIONS, useTakingState } from './useTakingState.js';
import { useTakingTimer } from './useTakingTimer.js';
import type { TakingProps } from './types.js';
import { useTestWatch } from './watch.js';

/** One sitting of a test: what is loaded, answered and left of the time, and what the buttons do. */
export function useTaking(props: TakingProps) {
  const s = useTakingState(props);
  const data = s.loadState.status === 'loaded' ? s.loadState.data : undefined;
  const locked = data ? requiresLockedAnswers(data.assessment.policy) : false;
  const draft = useAssessmentDraft({
    assessmentId: props.assessmentId, attemptId: s.attemptId, token: props.token, questions: data?.questions ?? EMPTY_QUESTIONS, locked,
    paused: !!props.preview || s.secondsLeft === 0 || s.submitState.status === 'submitting' || s.submitState.status === 'done',
  });
  useTakingSession(s, draft, locked);
  useTakingTimer(s);
  const actions = takingAnswers(s, draft);
  const watchNotices = useTestWatch({ loadState: s.loadState, submit: s.submitState.status, started: s.sessionReady, locked,
    question: data?.questions[s.currentIndex], recorded: s.recorded, attemptId: s.attemptId, preview: !!props.preview, onTimeout: (question) => void actions.checkAnswer(question, true) });
  return {
    ...s, ...actions, draft, watchNotices,
    submit: (event: FormEvent<HTMLFormElement>) => submitAttempt(event, s, draft),
    /** The preview starts over without asking the server. */
    restartPreview() {
      if (!props.preview) return;
      s.setSelected({}); s.setRecorded({}); s.setCurrentIndex(props.preview.startIndex); s.setSubmitState({ status: 'idle' });
    },
  };
}

export type Taking = ReturnType<typeof useTaking>;
