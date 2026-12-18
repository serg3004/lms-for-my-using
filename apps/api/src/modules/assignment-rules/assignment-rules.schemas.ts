import { z } from 'zod';

export const ruleTriggerSchema = z.enum(['join', 'move', 'any']);
const roleSchema = z.enum(['learner', 'instructor', 'mentor', 'manager', 'admin']);

export const assignmentRuleBodySchema = z.object({
  name: z.string().trim().min(1).max(160),
  trigger: ruleTriggerSchema.default('join'),
  departmentId: z.guid().nullable().default(null),
  positionId: z.guid().nullable().default(null),
  role: roleSchema.nullable().default(null),
  dueDays: z.number().int().min(1).max(365).default(14),
  unassign: z.boolean().default(false),
  enabled: z.boolean().default(true),
  courseIds: z.array(z.guid()).min(1).max(50),
});
export type AssignmentRuleBody = z.infer<typeof assignmentRuleBodySchema>;

export const assignmentRuleUpdateSchema = assignmentRuleBodySchema.partial();

export const assignmentRulePreviewSchema = z.object({
  departmentId: z.guid().nullable().optional(),
  positionId: z.guid().nullable().optional(),
  role: roleSchema.nullable().optional(),
});
