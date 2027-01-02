import { assessmentMaterialSchema } from '@lms/shared/longread-media';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';

import { validateQuestionDefinition } from '../../common/assessment-question-definition.js';
import { createAssessmentQuestionSchema } from './assessment-questions.schemas.js';

export const bankContentSchema = createAssessmentQuestionSchema.omit({ organizationId: true, order: true }).extend({
  text: z.string().max(4000).nullable().optional(),
  imageUrl: z.string().max(2000).nullable().optional(), material: assessmentMaterialSchema.nullable().optional(),
  options: z.array(z.object({
    text: z.string().trim().min(1).max(2000).nullable(),
    imageUrl: z.string().trim().min(1).max(2000).nullable(), material: assessmentMaterialSchema.nullable().optional(),
    isCorrect: z.boolean(),
  }).refine((option) => option.text || option.imageUrl || option.material)).max(100),
  correctFeedback: z.string().max(2000).nullable().optional(),
  incorrectFeedback: z.string().max(2000).nullable().optional(), topic: z.string().trim().max(80).nullable().optional(),
});
export type BankContent = z.infer<typeof bankContentSchema>;

export function validateContent(input: unknown) {
  const content = bankContentSchema.parse(input);
  const definition = validateQuestionDefinition(content.type, content.definition);
  const correct = content.options.filter((option) => option.isCorrect).length;
  if (definition ? content.options.length : content.options.length < 2 || correct === 0 || (content.type !== 'multiple_choice' && correct !== 1)) {
    throw new BadRequestException('Invalid question options');
  }
  return content;
}

export function placementData(content: BankContent) {
  return {
    title: content.title, type: content.type, text: content.text ?? null, imageUrl: content.imageUrl ?? null, material: content.material ?? null,
    scoringMode: content.scoringMode, definition: content.definition ?? Prisma.DbNull,
    correctFeedback: content.correctFeedback ?? null, incorrectFeedback: content.incorrectFeedback ?? null, topic: content.topic || null,
  };
}

export function placementOptions(content: BankContent, organizationId: string) {
  return content.options.map((option, order) => ({ ...option, organizationId, order }));
}
