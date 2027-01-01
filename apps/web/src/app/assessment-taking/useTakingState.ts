import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiRequest } from '../../shared/apiClient.js';
import { assessmentTokenQuery, getAssessment, startAssessmentAttempt } from '../../shared/api/assessments.js';
import type { RecordedAssessmentAnswer } from '../../shared/api/types.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { supportsTakingQuestion, type QuestionWithOptions, type SelectedAnswers } from './model.js';
import type { LearnerAssessmentTakingData, SubmitState, TakingProps } from './types.js';

const EMPTY_QUESTIONS: QuestionWithOptions[] = [];

/** The test with its questions; with a title screen the attempt starts only after «start». */
async function loadTaking({ assessmentId, token, preview }: TakingProps, titleAccepted: boolean): Promise<LearnerAssessmentTakingData> {
  if (preview) return { assessment: preview.assessment, questions: preview.questions };
  const assessment = await getAssessment(assessmentId);
  if (assessment.presentation?.titleScreen && !titleAccepted) return { assessment, questions: EMPTY_QUESTIONS };
  if (!assessment.bankSampleSize) {
    // Check compatibility before starting the timer or persisting an attempt.
    const questions = await apiRequest<QuestionWithOptions[]>(
      `/assessments/${encodeURIComponent(assessmentId)}/quiz${assessmentTokenQuery(token)}`,
    );
    if (questions.some((question) => !supportsTakingQuestion(question))) return { assessment, questions };
  }
  const startedAttempt = await startAssessmentAttempt<QuestionWithOptions>(assessmentId, token, true);
  if (!startedAttempt.questions) throw new Error('Missing attempt questions');
  return { assessment, questions: startedAttempt.questions, startedAttempt };
}

// LearnerPages.smoke.spec.tsx sets states by the order of useState calls: secondsLeft is the ninth, the loaded test the sixteenth.
export function useTakingState(props: TakingProps) {
  const { t } = useTranslation();
  const [titleAccepted, setTitleAccepted] = useState(false);
  const [recorded, setRecorded] = useState<Record<string, RecordedAssessmentAnswer>>({});
  const [checking, setChecking] = useState(false);
  const [attemptId, setAttemptId] = useState<string>();
  const [sessionReady, setSessionReady] = useState(false);
  const [selected, setSelected] = useState<SelectedAnswers>({});
  const [submitState, setSubmitState] = useState<SubmitState>({ status: 'idle' });
  const [currentIndex, setCurrentIndex] = useState(props.preview?.startIndex ?? 0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [marked, setMarked] = useState<string[]>([]);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [expired, setExpired] = useState(false);
  const [startRetry, setStartRetry] = useState(0);
  const [expiryRetry, setExpiryRetry] = useState(0);
  const [timerError, setTimerError] = useState<string | null>(null);
  const { state: loadState } = useAsyncData<LearnerAssessmentTakingData>(
    () => loadTaking(props, titleAccepted),
    [props.assessmentId, t, props.token, props.preview, startRetry, titleAccepted],
    { unauthenticated: t('assessments.sessionExpired'), error: t('assessments.loadError') },
  );
  return {
    ...props, t, titleAccepted, setTitleAccepted, recorded, setRecorded, checking, setChecking, attemptId, setAttemptId, sessionReady, setSessionReady,
    selected, setSelected, submitState, setSubmitState, currentIndex, setCurrentIndex, secondsLeft, setSecondsLeft, marked, setMarked,
    deadline, setDeadline, expired, setExpired, startRetry, setStartRetry, expiryRetry, setExpiryRetry, timerError, setTimerError, loadState,
  };
}

export type TakingState = ReturnType<typeof useTakingState>;
export { EMPTY_QUESTIONS };
