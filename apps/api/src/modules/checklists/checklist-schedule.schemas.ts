import { z } from 'zod';

import { isTimeZone } from './checklist-schedule-time.js';
import { bulkAssignChecklistSchema } from './checklists.schemas.js';

export const saveChecklistScheduleSchema = z.object({
  active: z.boolean(),
  frequency: z.enum(['weekly', 'monthly']),
  /** 1 is Monday, 7 is Sunday; every day of the week is all seven. */
  weekdays: z.array(z.number().int().min(1).max(7)).max(7),
  monthDay: z.number().int().min(1).max(31).nullable(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  timezone: z.string().max(64).refine(isTimeZone, 'Unknown time zone'),
  dueHours: z.number().int().min(1).max(24 * 60),
  targets: bulkAssignChecklistSchema.shape.targets,
}).strict()
  .refine((value) => value.frequency !== 'weekly' || value.weekdays.length > 0, { message: 'Choose at least one day of the week', path: ['weekdays'] })
  .refine((value) => value.frequency !== 'monthly' || value.monthDay !== null, { message: 'Choose the day of the month', path: ['monthDay'] });
export type SaveChecklistScheduleInput = z.infer<typeof saveChecklistScheduleSchema>;

type Target = SaveChecklistScheduleInput['targets'][number];
/** «My team» of a manager: the one target without an id. */
export const isTeamTarget = (target: Target): target is Extract<Target, { type: 'manager_team' }> => target.type === 'manager_team';
