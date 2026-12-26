import { z } from 'zod';

export const assignmentStatusSchema = z.enum(['assigned', 'completed', 'cancelled']);

export const createAssignmentSchema = z
  .object({
    organizationId: z.guid(),
    courseId: z.guid(),
    userId: z.guid().optional(),
    groupId: z.guid().optional(),
    departmentId: z.guid().optional(),
    includeDescendants: z.boolean().default(false),
    status: assignmentStatusSchema.default('assigned'),
    dueAt: z.coerce.date().optional(),
    /** PR 581: the folder of the assignment list the assignment is created in. */
    folderId: z.guid().nullable().optional(),
    /** Stage 28.5: tell the people of the assignment (in the app and, when mail is set up, by e-mail). */
    notify: z.boolean().optional(),
  })
  .refine((input) => [input.userId, input.groupId, input.departmentId].filter(Boolean).length === 1, {
    message: 'Assignment must target exactly one of userId, groupId, or departmentId',
    path: ['userId'],
  })
  .refine((input) => input.departmentId !== undefined || !input.includeDescendants, {
    message: 'includeDescendants requires a departmentId target',
    path: ['includeDescendants'],
  });

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;

export const updateAssignmentStatusSchema = z.object({
  status: assignmentStatusSchema,
});
export type UpdateAssignmentStatusInput = z.infer<typeof updateAssignmentStatusSchema>;

/** Stage 27.10: the due date of an open assignment moves to a new day (null removes it). */
export const updateAssignmentDueSchema = z.object({
  dueAt: z.coerce.date().nullable(),
});

const assignmentReminderMaxItems = 50;

/** Stage 27.10: a reminder to the learners of open assignments. */
export const sendAssignmentRemindersSchema = z.object({
  assignmentIds: z.array(z.guid()).min(1).max(assignmentReminderMaxItems),
});

/** Stage 28.5: «Записать прогресс»: the share of the course, and the final score when it is 100. */
export const recordAssignmentProgressSchema = z.object({
  percent: z.number().int().min(0).max(100),
  score: z.number().int().min(0).max(100).optional(),
}).strict();
export type RecordAssignmentProgressInput = z.infer<typeof recordAssignmentProgressSchema>;
