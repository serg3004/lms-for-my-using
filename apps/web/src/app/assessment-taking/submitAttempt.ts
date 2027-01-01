import type { FormEvent } from 'react';
import { requiresLockedAnswers } from '@lms/shared/assessment-policy';
import { gameState, handedIn, readyToSubmit } from '../../features/assessment-game/GameBar.js';
import { createAssessmentAttempt, getAttemptResult } from '../../shared/api/assessments.js';
import { issueCertificate } from '../../shared/api/certificates.js';
import type { useAssessmentDraft } from './draft.js';
import { buildAssessmentAnswers, countAnsweredQuestions, getAssessmentSubmitErrorKey, supportsTakingQuestion } from './model.js';
import type { LearnerAssessmentTakingData } from './types.js';
import type { TakingState } from './useTakingState.js';

type Draft = ReturnType<typeof useAssessmentDraft>;
type Result = Awaited<ReturnType<typeof getAttemptResult>>;

/** A passed test of a course gives its certificate; a failure to issue it never hides the result. */
async function certificateFor(result: Result, assessment: LearnerAssessmentTakingData['assessment']) {
  const courseId = result.courseId === undefined ? assessment.courseId : result.courseId;
  if (!(result.effectiveResult?.passed ?? result.passed) || !courseId) return null;
  try {
    const cert = await issueCertificate({ organizationId: result.organizationId, courseId, userId: result.userId, assessmentAttemptId: result.id });
    return cert.id;
  } catch {
    return null;
  }
}

/** The server closed the attempt because the time ran out. */
const ranOutOfTime = (result: Result, limit: number | null | undefined) => Boolean(limit && result.status === 'completed' && !result.passed && result.completedAt
  && Date.parse(result.completedAt) - Date.parse(result.startedAt) >= limit * 60_000);

async function send(s: TakingState, draft: Draft, data: LearnerAssessmentTakingData, finished: ReturnType<typeof gameState>) {
  const attempt = await createAssessmentAttempt(s.assessmentId, buildAssessmentAnswers(handedIn(finished, data.questions, s.recorded), s.selected), s.token, s.attemptId);
  const result = await getAttemptResult(attempt.id);
  if (ranOutOfTime(result, data.assessment.timeLimitMinutes)) {
    draft.clear();
    s.setExpired(true);
    return;
  }
  const certificateId = await certificateFor(result, data.assessment);
  draft.clear();
  s.setSubmitState({ status: 'done', result, certificateId });
}

/** Hands the test in, unless something required is still unanswered. */
export async function submitAttempt(event: FormEvent<HTMLFormElement>, s: TakingState, draft: Draft) {
  event.preventDefault();
  const { loadState, preview, selected, recorded, secondsLeft, sessionReady, t } = s;
  if (loadState.status !== 'loaded' || loadState.data.questions.some((question) => !supportsTakingQuestion(question))) return;
  const answered = loadState.data.questions.slice(preview?.startIndex ?? 0);
  const finished = gameState(loadState.data.assessment.policy, answered, recorded);
  const ready = readyToSubmit(finished, requiresLockedAnswers(loadState.data.assessment.policy), answered, recorded, countAnsweredQuestions(answered, selected));
  if (secondsLeft === 0 || !sessionReady || !ready) {
    s.setSubmitState({ status: 'error', message: t('assessments.errorAnswerAll') });
    return;
  }
  s.setSubmitState({ status: 'submitting' });
  try {
    if (preview) s.setSubmitState({ status: 'done', result: await preview.submit(handedIn(finished, answered, recorded), selected), certificateId: null });
    else await send(s, draft, loadState.data, finished);
  } catch (error) {
    s.setSubmitState({ status: 'error', message: t(getAssessmentSubmitErrorKey(error)) });
  }
}
