import { z } from 'zod';
import { richTextSchema } from '@lms/shared/rich-text';

import { groupRuleSchema } from './groups.dynamic.js';

export const groupStatusSchema = z.enum(['active', 'archived']);

const groupSlugSchema = z
  .string()
  .trim()
  .min(3)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const createGroupSchema = z.object({
  organizationId: z.guid(),
  name: z.string().trim().min(1).max(120),
  slug: groupSlugSchema,
  description: richTextSchema(500).optional(),
  location: z.string().trim().max(120).optional(),
  status: groupStatusSchema.default('active'),
  isDynamic: z.boolean().default(false),
  rule: groupRuleSchema.optional(),
});

export type CreateGroupInput = z.infer<typeof createGroupSchema>;

export const updateGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: richTextSchema(500).nullable(),
    location: z.string().trim().max(120).nullable(),
    status: groupStatusSchema,
    isDynamic: z.boolean(),
    rule: groupRuleSchema.nullable(),
  })
  .partial();

export type UpdateGroupInput = z.infer<typeof updateGroupSchema>;

export const assignGroupMemberSchema = z.object({
  userId: z.guid(),
});

export type AssignGroupMemberInput = z.infer<typeof assignGroupMemberSchema>;

export const assignGroupManagerSchema = z.object({
  managerId: z.guid(),
});

export type AssignGroupManagerInput = z.infer<typeof assignGroupManagerSchema>;

export const listGroupsFilterSchema = z.enum(['active', 'archived', 'deleted']);
export type ListGroupsFilter = z.infer<typeof listGroupsFilterSchema>;

export const listGroupsQuerySchema = z.object({
  status: listGroupsFilterSchema.default('active'),
});
export type ListGroupsQuery = z.infer<typeof listGroupsQuerySchema>;

export const groupRulePreviewSchema = z.object({ rule: groupRuleSchema });
