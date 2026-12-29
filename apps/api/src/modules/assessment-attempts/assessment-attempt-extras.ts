import type { AssessmentPolicy } from '@lms/shared/assessment-policy';
import { assessmentAnswerSchema, type AssessmentAnswer } from '@lms/shared/assessment-question-types';
import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { gradeAssessmentAnswers, type QuestionWithOptions } from '../../common/assessment-grading.js';

/** Stage 28.11: retaking only the mistakes and the time of one question. */

/** Seconds of room for the way to the server, on top of the time of a question. */
const GRACE_SECONDS = 10;

type Scope = { organizationId: string; assessmentId: string; userId: string; placementId: string | null; longreadRevisionId: null };

export const readCarried = (value: unknown): AssessmentAnswer[] => assessmentAnswerSchema.array().parse(value ?? []);

export function notCarried<Q extends readonly { id: string }[]>(questions: Q, carried: AssessmentAnswer[]): Q {
  const known = new Set(carried.map((answer) => answer.questionId));
  return known.size ? questions.filter((question) => !known.has(question.id)) as readonly { id: string }[] as Q : questions;
}

/** The questions that count: those still asked (a lost game drops the ones not reached) and the carried ones, in their order. */
export function askedAndCarried<Q extends readonly { id: string }[]>(questions: Q, asked: Q, carried: AssessmentAnswer[]): Q {
  const kept = new Set([...asked.map((question) => question.id), ...carried.map((answer) => answer.questionId)]);
  return questions.filter((question) => kept.has(question.id)) as readonly { id: string }[] as Q;
}

/** The answers of this attempt with the carried ones in their place: a carried answer cannot be replaced. */
export function withCarried(carried: AssessmentAnswer[], answers: AssessmentAnswer[]): AssessmentAnswer[] {
  const known = new Set(carried.map((answer) => answer.questionId));
  return [...carried, ...answers.filter((answer) => !known.has(answer.questionId))];
}

function stillRight(question: QuestionWithOptions, answer: AssessmentAnswer) {
  try {
    return gradeAssessmentAnswers([question], [answer])[0]!.isCorrect;
  } catch {
    // The question was changed since: the old answer no longer fits it, so it is asked again.
    return false;
  }
}

/** Right answers of the last attempt that was not passed and that are still right for the questions as they are now. */
async function answersToCarry(tx: Prisma.TransactionClient, scope: Scope, questions: QuestionWithOptions[], policy: AssessmentPolicy): Promise<AssessmentAnswer[]> {
  if (!policy.retakeMistakesOnly) return [];
  const previous = await tx.assessmentAttempt.findFirst({
    where: { ...scope, status: 'completed', deletedAt: null, countsTowardResults: true },
    orderBy: [{ completedAt: 'desc' }, { createdAt: 'desc' }],
    select: { passed: true, answers: { where: { deletedAt: null, isCorrect: true, reviewPending: false },
      select: { questionId: true, selectedOptionId: true, selectedOptionIds: true, response: true } } },
  });
  if (!previous || previous.passed) return [];
  const carried = previous.answers.flatMap((row) => {
    const answer = assessmentAnswerSchema.safeParse({
      questionId: row.questionId,
      ...(row.selectedOptionId ? { selectedOptionId: row.selectedOptionId } : {}),
      ...(row.selectedOptionIds ? { selectedOptionIds: row.selectedOptionIds } : {}),
      ...(row.response ? { response: row.response } : {}),
    });
    const question = questions.find((item) => item.id === row.questionId);
    return answer.success && question && stillRight(question, answer.data) ? [answer.data] : [];
  });
  // Nothing left to ask means the failure had another reason (the time ran out): the whole test is taken again.
  return carried.length < questions.length ? carried : [];
}

/** The answer as it is taken: after the time of the question has run out it is kept as no answer. */
export function timedAnswer<T extends { questionId: string }>(policy: AssessmentPolicy, startedAt: Date | null, answer: T): T | { questionId: string; timedOut: true } {
  const timedOut = 'timedOut' in answer && Boolean(answer.timedOut);
  if (!policy.questionSeconds) {
    if (timedOut) throw new BadRequestException('This assessment has no time per question');
    return answer;
  }
  if (timedOut) return answer;
  if (!startedAt) throw new BadRequestException('Open the question before answering it');
  return Date.now() - startedAt.getTime() > (policy.questionSeconds + GRACE_SECONDS) * 1000 ? { questionId: answer.questionId, timedOut: true } : answer;
}

/** What a new attempt keeps of the one before, ready to be saved with it. */
export async function carriedData(...args: Parameters<typeof answersToCarry>) {
  const carried = await answersToCarry(...args);
  return carried.length ? { carriedAnswers: carried } : {};
}
