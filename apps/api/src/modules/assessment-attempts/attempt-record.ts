import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { draftAssessmentAnswerSchema, type AssessmentAnswer } from '@lms/shared/assessment-question-types';
import { requiresLockedAnswers, type AssessmentPolicy } from '@lms/shared/assessment-policy';
import { z } from 'zod';
import { publicAnswerKey } from '../../common/assessment-answer-key.js';
import { gradeAssessmentAnswers } from '../../common/assessment-grading.js';
import { assertAssessmentWindow, readAssessmentPolicy } from '../../common/assessment-policy.js';
import { seededShuffle } from '../../common/seeded-shuffle.js';
import { notCarried, readCarried, timedAnswer } from './assessment-attempt-extras.js';
import { assertDraftAnswer } from './assessment-draft-answer.js';
import { assertGameGoesOn } from './assessment-game.js';
import { attemptScopeOf, ranOut, type AttemptRun } from './attempt-data.js';
import { attemptQuestions, lockAssessment } from './attempt-lookups.js';

export type AnswerInput = { attemptId: string; answer: AssessmentAnswer | { questionId: string; clear: true } };

type Questions = Awaited<ReturnType<typeof attemptQuestions>>;

type Taking = {
  attemptId: string; questionStartedAt: Date | null; survey: boolean; policy: AssessmentPolicy;
  /** All questions of the attempt, and those asked, in the order the learner sees them. */
  questions: Questions; ordered: Questions; saved: AssessmentAnswer[];
};

/** Where answers may still change, the draft keeps the latest one of every question. */
async function saveDraft(tx: Prisma.TransactionClient, taking: Taking, input: AnswerInput['answer']) {
  const question = taking.questions.find(({ id }) => id === input.questionId);
  if (!question) throw new BadRequestException('Answer question does not belong to assessment');
  const next = taking.saved.filter(({ questionId }) => questionId !== question.id);
  if (!('clear' in input)) {
    assertDraftAnswer(question, input, taking.survey, taking.policy.multipleAnswerScoring === 'partial');
    next.push(input);
  }
  await tx.assessmentAttempt.updateMany({
    where: { id: taking.attemptId, status: 'in_progress' }, data: { lockedAnswers: next },
  });
  return { answer: input };
}

/** Where answers lock, they are taken one by one in order, and the learner may be told at once. */
async function lockAnswer(tx: Prisma.TransactionClient, taking: Taking, input: AnswerInput['answer']) {
  if ('clear' in input) throw new BadRequestException('Locked answers cannot be cleared');
  const { saved, ordered, policy } = taking;
  const previous = saved.find((answer) => answer.questionId === input.questionId);
  const question = previous ? ordered.find(({ id }) => id === previous.questionId) : ordered[saved.length];
  if (!question || question.id !== input.questionId) throw new BadRequestException('Answer the current assessment question first');
  assertGameGoesOn(policy, ordered, saved, Boolean(previous));

  const answer = previous ?? timedAnswer(policy, taking.questionStartedAt, input);
  const [grade] = gradeAssessmentAnswers([question], [answer], taking.survey, policy.multipleAnswerScoring === 'partial');
  if (!previous) await tx.assessmentAttempt.update({ where: { id: taking.attemptId }, data: { lockedAnswers: [...saved, answer], questionStartedAt: null } });
  if (taking.survey) return { answer };
  if (grade!.reviewPending || policy.incorrectAnswer !== 'immediate') return { answer };
  return { answer, isCorrect: grade!.isCorrect,
    feedback: policy.showFeedback ? (grade!.isCorrect ? question.correctFeedback : question.incorrectFeedback) : undefined,
    ...(!grade!.isCorrect ? publicAnswerKey(question) : {}) };
}

export async function recordInAttempt(tx: Prisma.TransactionClient, run: AttemptRun, input: AnswerInput) {
  const current = await lockAssessment(tx, run.assessmentId, run.organizationId);
  const policy = readAssessmentPolicy(current.policy);
  assertAssessmentWindow(policy);
  const active = await tx.assessmentAttempt.findFirst({
    where: { id: input.attemptId, ...attemptScopeOf(run), status: 'in_progress', deletedAt: null },
    select: { id: true, startedAt: true, lockedAnswers: true, bankQuestionSnapshot: true, carriedAnswers: true, questionStartedAt: true },
  });
  if (!active || ranOut(active.startedAt, current.timeLimitMinutes, Date.now())) {
    throw new BadRequestException('Assessment has no active attempt');
  }
  const questions = await attemptQuestions(tx, run, active);
  const shuffled = current.randomizeOrder && !active.bankQuestionSnapshot ? seededShuffle([...questions], `${run.assessmentId}:${run.userId}`) : questions;
  const taking: Taking = {
    attemptId: active.id, questionStartedAt: active.questionStartedAt, survey: current.mode === 'survey', policy,
    questions, ordered: notCarried(shuffled, readCarried(active.carriedAnswers)) as Questions,
    saved: z.array(draftAssessmentAnswerSchema).parse(active.lockedAnswers ?? []),
  };
  return requiresLockedAnswers(policy) ? lockAnswer(tx, taking, input.answer) : saveDraft(tx, taking, input.answer);
}
