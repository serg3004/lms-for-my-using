import { COURSE_COLORS, COURSE_ICONS } from '@lms/shared/constants/course-cover';
import { z } from 'zod';

const objectTypes = ['course', 'checklist', 'longread', 'assessment', 'department'] as const;
export type ObjectType = (typeof objectTypes)[number];

export const objectTypeSchema = z.enum(objectTypes);

export const setObjectAccessSchema = z.object({
  mode: z.enum(['all', 'selected']),
  members: z.array(z.object({ userId: z.guid(), level: z.enum(['view', 'edit']) })).max(200).default([]),
});
export type SetObjectAccessInput = z.infer<typeof setObjectAccessSchema>;

export const createCommentSchema = z.object({
  targetType: objectTypeSchema,
  targetId: z.guid(),
  body: z.string().trim().min(1).max(2000),
});

export const commentsQuerySchema = z.object({ targetType: objectTypeSchema, targetId: z.guid() });

export const candidatesQuerySchema = z.object({ search: z.string().trim().max(100).default('') });

export const historyQuerySchema = z.object({ page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().positive().max(100).default(50) });

/** Stage 27.16: the cover of a card in the library of longreads, tests and checklists (courses keep theirs on the course). */
export const coverTypeSchema = z.enum(['longread', 'assessment', 'checklist']);
export const coversQuerySchema = z.object({ type: coverTypeSchema });
export const setCoverSchema = z.object({ color: z.enum(COURSE_COLORS).nullable(), icon: z.enum(COURSE_ICONS).nullable() }).strict();
export type SetCoverInput = z.infer<typeof setCoverSchema>;
