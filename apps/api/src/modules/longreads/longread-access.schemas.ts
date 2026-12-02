import { z } from 'zod';

export const assignmentRole = z.enum(['learner', 'instructor', 'mentor', 'manager', 'admin']);
const dueDays = z.number().int().min(1).max(3650);

export const createLongreadRule = z.discriminatedUnion('target', [
  z.object({ target: z.literal('department'), targetId: z.guid(), dueDays }).strict(),
  z.object({ target: z.literal('group'), targetId: z.guid(), dueDays }).strict(),
  z.object({ target: z.literal('role'), targetId: assignmentRole, dueDays }).strict(),
]);
export const toggleLongreadRule = z.object({ enabled: z.boolean() }).strict();
export const longreadCatalogSettings = z.object({
  catalogListed: z.boolean(),
  catalogDescription: z.string().trim().max(1000).nullable(),
  catalogCoverUrl: z.url({ protocol: /^https$/ }).max(2048).nullable(),
  catalogDueDays: dueDays,
}).strict();

export type RuleInput = z.infer<typeof createLongreadRule>;
export type CatalogSettings = z.infer<typeof longreadCatalogSettings>;
