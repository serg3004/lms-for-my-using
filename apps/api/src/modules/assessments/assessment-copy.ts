import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { lockAssessmentFolders } from './assessment-folder-lock.js';
import { assessmentSelect } from './assessments.selects.js';
import { assessmentEditorContentSchema } from './assessments.schemas.js';

const copySourceSelect = (organizationId: string) => ({
  ...assessmentSelect,
  editorDraft: true,
  questions: {
    where: { organizationId, deletedAt: null },
    select: {
      type: true, title: true, text: true, imageUrl: true, material: true, points: true, order: true, definition: true, scoringMode: true, correctFeedback: true, incorrectFeedback: true,
      options: { where: { organizationId, deletedAt: null }, select: { text: true, imageUrl: true, material: true, isCorrect: true, order: true } },
    },
  },
} as const);

type Draft = ReturnType<typeof assessmentEditorContentSchema.parse>;

function draftQuestions(draft: Draft | null) {
  return draft?.questions.map(({ type, title, text, imageUrl, material, points, definition, scoringMode, options, correctFeedback, incorrectFeedback, topic }, order) => ({
    type, title, text, imageUrl, material, points, definition, scoringMode, order, correctFeedback, incorrectFeedback, topic,
    options: options.map(({ text, imageUrl, material, isCorrect }, order) => ({ text, imageUrl, material, isCorrect, order })),
  }));
}

/** A new draft test made of the source's unpublished changes when there are any, else of the source itself. */
export async function copyAssessmentIn(tx: Prisma.TransactionClient, id: string, organizationId: string, createdBy: string) {
  await lockAssessmentFolders(tx, organizationId);
  const source = await tx.assessment.findFirst({
    where: { id, organizationId, deletedAt: null },
    select: copySourceSelect(organizationId),
  });
  if (!source) throw new NotFoundException('Assessment not found');
  const { questions, isLongreadExercise, courseId, folderId, title, description, material, mode, passingScore, maxAttempts,
    timeLimitMinutes, availableAfterCourseCompletion, passMessage, failMessage, showCorrectAnswers, randomizeOrder } = source;
  const draft = source.editorDraft == null ? null : assessmentEditorContentSchema.parse(source.editorDraft);
  const copiedQuestions = draftQuestions(draft) ?? questions;
  return tx.assessment.create({
    data: {
      courseId, folderId, title, description, material, mode, passingScore, maxAttempts, timeLimitMinutes,
      availableAfterCourseCompletion, passMessage, failMessage, showCorrectAnswers, randomizeOrder,
      policy: source.policy ?? Prisma.DbNull,
      presentation: source.presentation ?? Prisma.DbNull, remedial: source.remedial ?? Prisma.DbNull,
      ...draft?.settings,
      organizationId, createdBy, slug: `copy-${randomUUID()}`, status: 'draft',
      // A copy is an independent assessment, even when the source came from a longread.
      lessonId: isLongreadExercise ? null : source.lessonId,
      questions: { create: copiedQuestions.map(({ options, definition, ...question }) => ({
        ...question, organizationId, definition: definition ?? Prisma.DbNull,
        options: { create: options.map((option) => ({ ...option, organizationId })) },
      })) },
    },
    select: assessmentSelect,
  });
}
