import { z } from 'zod';
import { richTextSchema } from '@lms/shared/rich-text';

export const lessonStatusSchema = z.enum(['draft', 'published', 'archived']);
export const lessonTypeSchema = z.enum(['video', 'text', 'test', 'checklist', 'workplace_check', 'photo', 'practical', 'longread']);

const lessonSlugSchema = z
  .string()
  .trim()
  .min(3)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const createLessonSchema = z.object({
  organizationId: z.guid(),
  courseId: z.guid(),
  title: z.string().trim().min(1).max(160),
  slug: lessonSlugSchema,
  description: richTextSchema(1000).optional(),
  type: lessonTypeSchema.default('text'),
  order: z.number().int().min(0).default(0),
  /** Stage 27.5: the module of the lesson. */
  sectionTitle: z.string().trim().min(1).max(120).nullable().optional(),
  status: lessonStatusSchema.default('draft'),
});

export type CreateLessonInput = z.infer<typeof createLessonSchema>;

export const updateLessonStatusSchema = z.object({
  status: lessonStatusSchema,
});
export type UpdateLessonStatusInput = z.infer<typeof updateLessonStatusSchema>;

export const updateLessonSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    description: richTextSchema(1000).nullable(),
    type: lessonTypeSchema,
    order: z.number().int().min(0),
    sectionTitle: z.string().trim().min(1).max(120).nullable(),
    status: lessonStatusSchema,
  })
  .partial();
export type UpdateLessonInput = z.infer<typeof updateLessonSchema>;

export const reorderLessonsSchema = z.object({
  lessonIds: z.array(z.guid()).min(1),
});
export type ReorderLessonsInput = z.infer<typeof reorderLessonsSchema>;
