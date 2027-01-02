import { Prisma } from '@prisma/client';

import type { SaveAssessmentEditorInput } from './assessments.schemas.js';

type Question = SaveAssessmentEditorInput['content']['questions'][number];
export type TestKey = { tx: Prisma.TransactionClient; id: string; organizationId: string };

export const liveQuestions = ({ id, organizationId }: Omit<TestKey, 'tx'>) => ({ assessmentId: id, organizationId, deletedAt: null, bankSampleCandidate: false });

async function writeOptions({ tx, organizationId }: TestKey, questionId: string, options: Question['options'], deletedAt: Date) {
  await tx.assessmentAnswerOption.updateMany({
    where: { questionId, organizationId, deletedAt: null, id: { notIn: options.map((option) => option.id) } },
    data: { deletedAt },
  });
  for (const [optionOrder, { id: optionId, ...fields }] of options.entries()) {
    const option = { ...fields, order: optionOrder, deletedAt: null };
    await tx.assessmentAnswerOption.upsert({
      where: { id: optionId, questionId, organizationId },
      update: option,
      create: { ...option, id: optionId, questionId, organizationId },
    });
  }
}

/** Puts the editor's questions in place of the live ones. A question linked to the bank only takes its points and place. */
export async function writeQuestions(key: TestKey, questions: Question[], linkedIds: Set<string>) {
  const { tx, id, organizationId } = key;
  const deletedAt = new Date();
  await tx.assessmentQuestion.updateMany({
    where: { ...liveQuestions(key), id: { notIn: questions.map((question) => question.id) } },
    data: { deletedAt },
  });
  for (const [order, { id: questionId, options, definition, ...fields }] of questions.entries()) {
    if (linkedIds.has(questionId)) {
      await tx.assessmentQuestion.update({ where: { id: questionId }, data: { points: fields.points, order } });
      continue;
    }
    const question = { ...fields, order, definition: definition ?? Prisma.DbNull, deletedAt: null };
    await tx.assessmentQuestion.upsert({
      where: { id: questionId, assessmentId: id, organizationId },
      update: question,
      create: { ...question, id: questionId, assessmentId: id, organizationId },
    });
    await writeOptions(key, questionId, options, deletedAt);
  }
}
