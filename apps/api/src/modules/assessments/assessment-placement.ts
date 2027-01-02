import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { documentWhere } from '../longreads/public.js';
import type { AssessmentPlacementInput } from './assessments.schemas.js';

type Target = { assessmentId: string; organizationId: string };
type Location = Omit<AssessmentPlacementInput, 'questionId'>;

/** The longread document an exercise block belongs to, locked for the rest of the transaction. */
async function lockDocument(tx: Prisma.TransactionClient, organizationId: string, input: AssessmentPlacementInput) {
  const document = await tx.longreadDocument.findFirst({
    where: input.longreadId ? { longreadId: input.longreadId, organizationId, longread: { deletedAt: null } } : documentWhere(input.lessonId!, organizationId),
    select: { id: true, longreadId: true },
  });
  if (!document) throw new NotFoundException('Longread not found');
  await tx.$queryRaw`SELECT id FROM longread_documents WHERE id = ${document.id}::uuid FOR UPDATE`;
  return document;
}

/** Puts the question into the exercise block, taking the block from any other test. */
async function fillExerciseBlock(tx: Prisma.TransactionClient, { assessmentId, organizationId }: Target, input: AssessmentPlacementInput, documentId: string) {
  const block = await tx.longreadBlock.findFirst({
    where: { id: input.longreadBlockId!, organizationId, type: 'exercise',
      chapter: { documentId } },
    select: { id: true, content: true },
  });
  if (!block) throw new NotFoundException('Longread exercise not found');
  const question = await tx.assessmentQuestion.findFirst({
    where: { id: input.questionId, assessmentId, organizationId, deletedAt: null }, select: { id: true },
  });
  if (!question) throw new NotFoundException('Assessment question not found');
  await tx.assessmentPlacement.updateMany({
    where: { organizationId, longreadBlockId: block.id, assessmentId: { not: assessmentId }, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  const content = block.content && typeof block.content === 'object' && !Array.isArray(block.content) ? block.content : {};
  await tx.longreadBlock.update({ where: { id: block.id }, data: { content: { ...content, questionId: question.id } } });
  await tx.longreadDocument.update({ where: { id: documentId }, data: { draftRevision: { increment: 1 } } });
}

const locationKeyOf = (input: AssessmentPlacementInput) =>
  input.longreadBlockId ? `block:${input.longreadBlockId}`
    : input.lessonId ? `lesson:${input.lessonId}` : `course:${input.courseId}`;

export async function attachPlacementIn(tx: Prisma.TransactionClient, target: Target, input: AssessmentPlacementInput) {
  const { assessmentId, organizationId } = target;
  // The question belongs to the exercise block, not to the placement row.
  const placed: Location & { questionId?: string } = { ...input };
  delete placed.questionId;
  const assessment = await tx.assessment.findFirst({
    where: { id: assessmentId, organizationId, deletedAt: null }, select: { id: true },
  });
  if (!assessment) throw new NotFoundException('Assessment not found');
  if (input.longreadBlockId) {
    const document = await lockDocument(tx, organizationId, input);
    placed.longreadId = document.longreadId ?? undefined;
    await fillExerciseBlock(tx, target, input, document.id);
  }
  const locationKey = locationKeyOf(input);
  return tx.assessmentPlacement.upsert({
    where: { assessmentId_locationKey: { assessmentId, locationKey } },
    create: { assessmentId, organizationId, locationKey, ...placed },
    update: { deletedAt: null },
  });
}
