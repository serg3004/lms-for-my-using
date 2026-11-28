/**
 * PR 543: the result of an attempt as a neutral sequence of events (an attempt started, a question was answered,
 * an attempt finished with a score and a status). Records of xAPI statements and the fields of SCORM 1.2 and 2004
 * are built from these events later; nothing here knows about either standard, and nothing here sends anything.
 */
export type AssessmentResultStatus = 'passed' | 'failed' | 'completed' | 'pending_review';

export type AssessmentResultEvent =
  | { type: 'attempt_started'; attemptId: string; assessmentId: string; userId: string; at: string }
  | { type: 'question_answered'; attemptId: string; assessmentId: string; userId: string; at: string;
      questionId: string; correct: boolean | null; score: number; reviewPending: boolean }
  | { type: 'attempt_completed'; attemptId: string; assessmentId: string; userId: string; at: string;
      score: number; maxScore: number; percentage: number; status: AssessmentResultStatus };

type AttemptSource = {
  id: string; assessmentId: string; userId: string; status: 'in_progress' | 'completed' | 'pending_review';
  score: number; maxScore: number; percentage: number; passed: boolean; startedAt: Date; completedAt: Date | null;
};
type AnswerSource = { questionId: string; isCorrect: boolean; score: number; reviewPending: boolean; createdAt: Date };

/** A survey (mode `survey`) has no verdict, so its finished attempt is `completed`, never `passed` or `failed`. */
function finishedStatus(attempt: AttemptSource, survey: boolean): AssessmentResultStatus {
  if (attempt.status === 'pending_review') return 'pending_review';
  if (survey) return 'completed';
  return attempt.passed ? 'passed' : 'failed';
}

/** The events of one attempt in the order they happened; an attempt still in progress has no completion event. */
export function attemptToEvents(attempt: AttemptSource, answers: readonly AnswerSource[], survey = false): AssessmentResultEvent[] {
  const base = { attemptId: attempt.id, assessmentId: attempt.assessmentId, userId: attempt.userId };
  const events: AssessmentResultEvent[] = [{ type: 'attempt_started', ...base, at: attempt.startedAt.toISOString() }];
  const ordered = [...answers].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.questionId.localeCompare(b.questionId));
  for (const answer of ordered) {
    events.push({
      type: 'question_answered', ...base, at: answer.createdAt.toISOString(), questionId: answer.questionId,
      // An answer waiting for a person's review has no verdict yet.
      correct: answer.reviewPending ? null : answer.isCorrect, score: answer.score, reviewPending: answer.reviewPending,
    });
  }
  if (attempt.status !== 'in_progress' && attempt.completedAt) {
    events.push({
      type: 'attempt_completed', ...base, at: attempt.completedAt.toISOString(), score: attempt.score, maxScore: attempt.maxScore,
      percentage: attempt.percentage, status: finishedStatus(attempt, survey),
    });
  }
  return events;
}
