import type { Prisma } from '@prisma/client';

/* The fields of questions and answer options each kind of reader gets; a learner never gets the right answers. */

export const assessmentQuestionSelect = {
  id: true,
  organizationId: true,
  assessmentId: true,
  type: true,
  title: true,
  text: true,
  imageUrl: true, material: true,
  points: true,
  order: true,
  scoringMode: true,
  definition: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const assessmentAnswerOptionSelect = {
  id: true,
  organizationId: true,
  questionId: true,
  text: true,
  imageUrl: true, material: true,
  isCorrect: true,
  order: true,
  createdAt: true,
  updatedAt: true,
} as const;

const learnerQuizOptionsSelect = {
  where: { deletedAt: null },
  orderBy: [{ order: 'asc' as const }, { createdAt: 'asc' as const }],
  select: {
    id: true,
    questionId: true,
    text: true,
    imageUrl: true, material: true,
    order: true,
  },
};

export const learnerAssessmentQuestionSelect = {
  id: true,
  organizationId: true,
  assessmentId: true,
  type: true,
  title: true,
  text: true,
  imageUrl: true, material: true,
  points: true,
  order: true,
  scoringMode: true,
  definition: true,
  options: learnerQuizOptionsSelect,
} as const;

export const publishedEditSelect = {
  status: true,
  attempts: { where: { deletedAt: null }, take: 1, select: { id: true } },
} as const satisfies Prisma.AssessmentSelect;
