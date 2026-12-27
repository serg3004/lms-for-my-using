import { z } from 'zod';

export const headSchema = z.object({ userId: z.guid().nullable() }).strict();
export const seeBelowSchema = z.object({ seeBelow: z.boolean() }).strict();
const teamRoleSchema = z.enum(['deputy', 'hrbp', 'mentor', 'trainer']);
export const teamMemberSchema = z.object({ userId: z.guid(), role: teamRoleSchema }).strict();

export const transferSchema = z
  .object({ userIds: z.array(z.guid()).min(1).max(500), departmentId: z.guid(), note: z.string().trim().max(300).optional() })
  .strict();
export type TransferInput = z.infer<typeof transferSchema>;

export const syncSettingsSchema = z
  .object({ source: z.enum(['hr', 'ad', 'c1', 'api']), schedule: z.enum(['hourly', 'daily', 'weekly']), enabled: z.boolean() })
  .strict();
export type SyncSettingsInput = z.infer<typeof syncSettingsSchema>;

export const structureLinesSchema = z.object({ text: z.string().max(20_000), apply: z.boolean().default(false) }).strict();

export const positionCourseListSchema = z.object({ courseIds: z.array(z.guid()).max(100) }).strict();
