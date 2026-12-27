import { isRightKey } from '@lms/shared/role-rights';
import { z } from 'zod';

/** A column of the matrix: a built-in role or the id of a custom one. */
const roleKey = z.union([z.enum(['admin', 'manager', 'instructor', 'mentor', 'learner']), z.guid()]);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const updateRoleRightsSchema = z
  .object({ changes: z.array(z.object({ role: roleKey, right: z.string().refine(isRightKey), granted: z.boolean() }).strict()).min(1).max(600) })
  .strict();
export type UpdateRoleRightsInput = z.infer<typeof updateRoleRightsSchema>;

export const createRightsRoleSchema = z
  .object({ name: z.string().trim().min(1).max(80), description: z.string().trim().max(500).nullable().optional(), color: color.optional(), basedOn: roleKey.nullable().optional() })
  .strict();
export type CreateRightsRoleInput = z.infer<typeof createRightsRoleSchema>;

export const editRightsRoleSchema = z
  .object({ version: z.number().int().min(1), name: z.string().trim().min(1).max(80).optional(), description: z.string().trim().max(500).nullable().optional(), color: color.optional() })
  .strict();
export type EditRightsRoleInput = z.infer<typeof editRightsRoleSchema>;
