import type { Prisma } from '@prisma/client';

export const assessmentSelect = {
  id: true,
  organizationId: true,
  courseId: true,
  lessonId: true,
  folderId: true,
  isLongreadExercise: true,
  title: true,
  slug: true,
  description: true, material: true, presentation: true,
  status: true,
  mode: true,
  passingScore: true,
  maxAttempts: true,
  timeLimitMinutes: true,
  bankSampleSize: true,
  policy: true,
  availableAfterCourseCompletion: true,
  passMessage: true,
  failMessage: true,
  showCorrectAnswers: true,
  randomizeOrder: true, remedial: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** What of a question counts as a change of the published test. */
export const assessmentRevisionQuestionSelect = {
  id: true, type: true, title: true, text: true, imageUrl: true, material: true, order: true, points: true,
  scoringMode: true, definition: true, correctFeedback: true, incorrectFeedback: true, topic: true,
  options: { where: { deletedAt: null }, orderBy: [{ order: 'asc' }, { id: 'asc' }],
    select: { id: true, text: true, imageUrl: true, material: true, order: true, isCorrect: true } },
} as const satisfies Prisma.AssessmentQuestionSelect;
