import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { publicQuestionDefinition } from '../../common/assessment-question-definition.js';
import { frozenAssessmentQuestionSchema } from '../../common/assessment-frozen.js';
import { gradeAssessmentAnswers } from '../../common/assessment-grading.js';
import { seededShuffle } from '../../common/seeded-shuffle.js';
import { notCarried, readCarried } from './assessment-attempt-extras.js';

/** Where an attempt is taken: on its own, or at a place in a course. */
export type AttemptLocation = { placementId: string | null; courseId: string | null };

/** Whose attempt of which test. */
export type AttemptRun = { assessmentId: string; userId: string; organizationId: string; location: AttemptLocation };

/** The attempts of one person at one place, as the counting and the resume read them. */
export function attemptScopeOf({ assessmentId, userId, organizationId, location }: AttemptRun) {
  return { assessmentId, userId, organizationId, placementId: location.placementId, longreadRevisionId: null };
}

export const bankSnapshotSchema = z.array(frozenAssessmentQuestionSchema.omit({ assessment: true }));

export const totalPoints = (questions: { points: number }[]) => questions.reduce((sum, question) => sum + question.points, 0);

export const ranOut = (startedAt: Date | undefined, limitMinutes: number | null, at: number) =>
  Boolean(startedAt && limitMinutes && at - startedAt.getTime() >= limitMinutes * 60_000);

function publicSample(snapshot: unknown, assessmentId: string, organizationId: string, userId: string, shuffle: boolean) {
  return bankSnapshotSchema.parse(snapshot).map(({ id, type, title, text, imageUrl, material, order, points, scoringMode, definition, options }) => {
    const key = `${assessmentId}:${userId}:${id}`;
    const publicOptions = options.map((option) => ({
      id: option.id, text: option.text, imageUrl: option.imageUrl, material: option.material, order: option.order, questionId: id,
    }));
    return {
      id, type, title, text, imageUrl, material, order, points, scoringMode, assessmentId, organizationId,
      options: definition ? [] : shuffle ? seededShuffle(publicOptions, key) : publicOptions,
      ...(definition ? { definition: publicQuestionDefinition(definition, key) } : {}),
    };
  });
}

/** The questions of an attempt as the learner gets them: those counted from the attempt before are not asked again. */
export function learnerQuestions(active: { bankQuestionSnapshot: unknown; carriedAnswers: unknown }, assessmentId: string, organizationId: string, userId: string, shuffle: boolean) {
  const carried = readCarried(active.carriedAnswers);
  const questions = notCarried(publicSample(active.bankQuestionSnapshot, assessmentId, organizationId, userId, shuffle), carried);
  return { questions, ...(carried.length ? { carriedCount: carried.length } : {}) };
}

export function freezeGradedAnswers(
  questions: ({ id: string; bankSampleCandidate?: boolean } & Prisma.InputJsonObject)[],
  answers: ReturnType<typeof gradeAssessmentAnswers>,
  assessment: { id: string; title: string; passingScore: number; maxAttempts: number | null;
    passMessage?: string | null; failMessage?: string | null; showCorrectAnswers?: boolean; policy?: Prisma.JsonValue; presentation?: Prisma.JsonValue },
) {
  const { id, title, passingScore, maxAttempts } = assessment;
  const resultSettings = {
    passMessage: assessment.passMessage ?? null, failMessage: assessment.failMessage ?? null,
    presentation: assessment.presentation ?? null,
    showCorrectAnswers: assessment.showCorrectAnswers ?? false, policy: assessment.policy ?? null,
  };
  return answers.map((answer, index) => {
    const question = { ...questions[index]! };
    delete question.bankSampleCandidate;
    return {
      ...answer,
      frozenQuestion: { question: { ...question, assessment: { id, title, passingScore, maxAttempts } }, revealAnswers: false, resultSettings },
    };
  });
}

export const attemptSelect = {
  longreadMetadata: true,
  id: true,
  organizationId: true,
  assessmentId: true,
  placementId: true,
  courseId: true,
  userId: true,
  status: true,
  score: true,
  maxScore: true,
  percentage: true,
  passed: true,
  startedAt: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const attemptAnswerSelect = {
  id: true,
  organizationId: true,
  attemptId: true,
  questionId: true,
  selectedOptionId: true,
  selectedOptionIds: true,
  response: true,
  reviewPending: true,
  reviewComment: true,
  isCorrect: true,
  score: true,
  createdAt: true,
  updatedAt: true,
} as const;
