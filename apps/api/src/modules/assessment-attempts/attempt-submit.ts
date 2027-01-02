import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { assessmentAnswerSchema } from '@lms/shared/assessment-question-types';
import { requiresLockedAnswers, type AssessmentPolicy } from '@lms/shared/assessment-policy';
import { z } from 'zod';
import { assertAssessmentWindow, assessmentAttemptOrder, completedAssessmentAttempts, effectiveAssessmentResult, readAssessmentPolicy } from '../../common/assessment-policy.js';
import { gradeAssessmentAnswers } from '../../common/assessment-grading.js';
import { recordCompletedAssessment } from '../../common/assessment-recording.js';
import { askedAndCarried, notCarried, readCarried, withCarried } from './assessment-attempt-extras.js';
import { gameQuestions } from './assessment-game.js';
import { attemptScopeOf, freezeGradedAnswers, ranOut, totalPoints, type AttemptRun } from './attempt-data.js';
import { attemptQuestions, ensureAttemptAllowed, ensureAttemptsLimit, lockAssessment, type AttemptAssessment } from './attempt-lookups.js';
import type { CreateAssessmentAttemptInput } from './assessment-attempts.schemas.js';

type Questions = Awaited<ReturnType<typeof attemptQuestions>>;

type Graded = {
  questions: Questions; answers: ReturnType<typeof gradeAssessmentAnswers>;
  score: number; maxScore: number; percentage: number; passed: boolean; expired: boolean; completedAt: Date;
  /** The running attempt to close, and how the course result is chosen when there are several. */
  attemptId: string | undefined; effective?: Parameters<typeof recordCompletedAssessment>[6];
};

const scoreOf = (answers: ReturnType<typeof gradeAssessmentAnswers>) => answers.reduce((sum, answer) => sum + answer.score, 0);

/** Writes the finished attempt; answers that wait for a person keep the passing score for later. */
function record(tx: Prisma.TransactionClient, run: AttemptRun, assessment: AttemptAssessment,
  { attemptId, effective, ...graded }: Graded) {
  const { assessmentId, userId, organizationId, location } = run;
  const { score, maxScore, percentage, passed, completedAt } = graded;
  const review = graded.answers.some((answer) => answer.reviewPending) ? { reviewPassingScore: graded.expired ? 101 : assessment.passingScore } : {};
  return recordCompletedAssessment(tx,
    { organizationId, assessmentId, userId, ...location, score, maxScore, percentage, passed, completedAt, status: 'completed', ...review },
    freezeGradedAnswers(graded.questions, graded.answers, assessment),
    location.courseId, assessment.title, attemptId, effective, assessment.mode === 'survey');
}

/** A test without a policy of its own: graded and stored in one call. A timed one must have been started. */
export async function submitOnce(tx: Prisma.TransactionClient, run: AttemptRun, input: CreateAssessmentAttemptInput) {
  const assessment = await lockAssessment(tx, run.assessmentId, run.organizationId);
  const inProgress = assessment.timeLimitMinutes
    ? await tx.assessmentAttempt.findFirst({
      where: { ...attemptScopeOf(run), status: 'in_progress', deletedAt: null },
      select: { id: true, startedAt: true, bankQuestionSnapshot: true },
    })
    : null;
  if (assessment.timeLimitMinutes && !inProgress) {
    throw new BadRequestException('Attempt was not started — call the start endpoint first');
  }
  if (!inProgress) {
    await ensureAttemptsLimit(tx, run, assessment.maxAttempts);
  }
  const questions = await attemptQuestions(tx, run, inProgress);
  const survey = assessment.mode === 'survey';
  const answers = gradeAssessmentAnswers(questions, input.answers, survey, readAssessmentPolicy(assessment.policy).multipleAnswerScoring === 'partial');
  const maxScore = survey ? 0 : totalPoints(questions);
  const score = scoreOf(answers);
  const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
  const expired = ranOut(inProgress?.startedAt, assessment.timeLimitMinutes, Date.now());
  // A survey is never passed or failed: its attempt only records that the employee answered.
  const passed = survey ? false : expired ? false : percentage >= assessment.passingScore;
  return record(tx, run, assessment,
    { questions, answers, score, maxScore, percentage, passed, expired, completedAt: new Date(), attemptId: inProgress?.id });
}

/** The running attempt a submission belongs to; a timed, locked or sampled test cannot be submitted without one. */
async function activeAttempt(tx: Prisma.TransactionClient, run: AttemptRun, assessment: AttemptAssessment, locked: boolean, attemptId: string | undefined) {
  const needed = Boolean(assessment.timeLimitMinutes || locked || assessment.bankSampleSize || attemptId);
  const active = needed
    ? await tx.assessmentAttempt.findFirst({ where: { ...attemptScopeOf(run), ...(attemptId ? { id: attemptId } : {}), status: 'in_progress', deletedAt: null },
      select: { id: true, startedAt: true, lockedAnswers: true, bankQuestionSnapshot: true, carriedAnswers: true } })
    : null;
  if (needed && !active) throw new BadRequestException('Attempt was not started — call the start endpoint first');
  return active;
}

type Active = Awaited<ReturnType<typeof activeAttempt>>;

/** A submission after the time has run out closes the attempt without reading the answers. */
async function closeLate(tx: Prisma.TransactionClient, attemptId: string, questions: Questions, completedAt: Date) {
  await tx.assessmentAttempt.updateMany({
    where: { id: attemptId, status: 'in_progress' },
    data: { status: 'completed', maxScore: totalPoints(questions), completedAt },
  });
  return attemptId;
}

function gradeByPolicy(assessment: AttemptAssessment, policy: AssessmentPolicy, questions: Questions, active: Active, input: CreateAssessmentAttemptInput) {
  const carried = readCarried(active?.carriedAnswers);
  const locked = requiresLockedAnswers(policy);
  const given = withCarried(carried, locked ? z.array(assessmentAnswerSchema).parse(active?.lockedAnswers ?? []) : input.answers);
  const scored = askedAndCarried(questions, gameQuestions(policy, notCarried(questions, carried), given), carried);
  const answers = gradeAssessmentAnswers(scored, given, assessment.mode === 'survey', policy.multipleAnswerScoring === 'partial');
  return { scored, answers };
}

/** With several attempts the course takes the result the policy chooses, not just the last one. */
function effectiveResult(tx: Prisma.TransactionClient, run: AttemptRun, assessment: AttemptAssessment, policy: AssessmentPolicy) {
  if (!policy.attemptPolicy || assessment.mode === 'survey') return undefined;
  const attemptPolicy = policy.attemptPolicy;
  return async () => effectiveAssessmentResult(attemptPolicy,
    await tx.assessmentAttempt.findMany({ where: completedAssessmentAttempts(attemptScopeOf(run)), orderBy: assessmentAttemptOrder,
      select: { id: true, percentage: true, passed: true } }), assessment.passingScore);
}

async function submittedBefore(tx: Prisma.TransactionClient, run: AttemptRun, attemptId: string | undefined) {
  if (!attemptId) return null;
  return tx.assessmentAttempt.findFirst({ where: {
    ...attemptScopeOf(run), id: attemptId, deletedAt: null, status: { in: ['completed', 'pending_review'] },
  }, select: { id: true } });
}

/** A test with a policy, a question bank or a named attempt: the window, the limits and the locked answers apply. */
export async function submitByPolicy(tx: Prisma.TransactionClient, run: AttemptRun, input: CreateAssessmentAttemptInput) {
  const assessment = await lockAssessment(tx, run.assessmentId, run.organizationId);
  const policy = readAssessmentPolicy(assessment.policy);
  const submitted = await submittedBefore(tx, run, input.attemptId);
  if (submitted) return submitted.id;
  assertAssessmentWindow(policy);
  const locked = requiresLockedAnswers(policy);
  if (locked && !input.attemptId) throw new BadRequestException('A locked assessment submission requires the attempt ID');
  const active = await activeAttempt(tx, run, assessment, locked, input.attemptId);
  if (!active) await ensureAttemptAllowed(tx, run, assessment.maxAttempts, policy);
  const questions = await attemptQuestions(tx, run, active);
  const now = new Date();
  if (active && input.attemptId && ranOut(active.startedAt, assessment.timeLimitMinutes, now.getTime())) {
    return closeLate(tx, active.id, questions, now);
  }
  const { scored, answers } = gradeByPolicy(assessment, policy, questions, active, input);
  const score = scoreOf(answers);
  const maxScore = assessment.mode === 'survey' ? 0 : totalPoints(questions);
  const completedAt = new Date();
  const expired = ranOut(active?.startedAt, assessment.timeLimitMinutes, completedAt.getTime());
  const percentage = expired && policy.attemptPolicy ? 0 : maxScore ? Math.round(score * 100 / maxScore) : 0;
  const passed = assessment.mode !== 'survey' && !expired && percentage >= assessment.passingScore;
  return record(tx, run, assessment, { questions: scored, answers, score, maxScore, percentage, passed, expired, completedAt,
    attemptId: active?.id, effective: effectiveResult(tx, run, assessment, policy) });
}
