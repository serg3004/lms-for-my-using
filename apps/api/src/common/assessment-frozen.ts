import { assessmentPresentationSchema } from '@lms/shared/assessment-presentation';
import { z } from 'zod';
import { questionTypeSchema, scoringModeSchema, questionDefinitionSchema } from '@lms/shared/assessment-question-types';

export const frozenAssessmentQuestionSchema = z.object({
  id: z.guid(), type: questionTypeSchema, title: z.string(), text: z.string().nullable(), imageUrl: z.string().nullable(), material: z.string().nullable().optional(),
  order: z.number().int().min(0),
  points: z.number().int().min(1), scoringMode: scoringModeSchema, definition: questionDefinitionSchema.nullable(),
  correctFeedback: z.string().nullable().optional(),
  incorrectFeedback: z.string().nullable().optional(),
  topic: z.string().nullable().optional(),
  options: z.array(z.object({ id: z.guid(), text: z.string().nullable(), imageUrl: z.string().nullable(), material: z.string().nullable().optional(), isCorrect: z.boolean(), order: z.number().int() }).strict()),
  assessment: z.object({ id: z.guid(), title: z.string(), passingScore: z.number().int().min(0).max(100), maxAttempts: z.number().int().min(1).nullable() }).strict(),
}).strict();
export type FrozenAssessmentQuestion = z.infer<typeof frozenAssessmentQuestionSchema>;
export const frozenAnswerQuestionSchema = z.union([
  z.object({ question: frozenAssessmentQuestionSchema, revealAnswers: z.boolean(), blockId: z.guid() }).strict(),
  z.object({ question: frozenAssessmentQuestionSchema, revealAnswers: z.literal(false), resultSettings: z.object({
    passMessage: z.string().nullable(), failMessage: z.string().nullable(),
    presentation: assessmentPresentationSchema.nullable().optional(),
    showCorrectAnswers: z.boolean(), policy: z.unknown(),
  }).optional() }).strict(),
]);
/** PR 549: a result read on its own has no course lesson (`lessonId` null); `longreadId` names the longread then. */
export const longreadResultMetadataSchema = z.object({ lessonId: z.guid().nullable(), longreadId: z.guid().nullable().optional(), version: z.number().int().min(1), title: z.string(), passingScore: z.number().int().min(0).max(100) }).strict();
export const publicLongreadContext = (data: z.infer<typeof longreadResultMetadataSchema>) => ({ lessonId: data.lessonId, ...(data.longreadId ? { longreadId: data.longreadId } : {}), version: data.version });

export function publicAttemptContext<T extends { longreadMetadata?: unknown }>(row: T) {
  const { longreadMetadata, ...value } = row;
  const parsed = longreadResultMetadataSchema.safeParse(longreadMetadata);
  return { ...value, ...(parsed.success ? { longread: publicLongreadContext(parsed.data) } : {}) };
}
