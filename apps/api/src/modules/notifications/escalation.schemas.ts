import { z } from 'zod';

export const ESCALATION_EVENTS = ['overdue', 'missed', 'viol', 'cert'] as const;
export const ESCALATION_RECIPIENTS = ['head', 'admin', 'user', 'deputy'] as const;
export const ESCALATION_CHANNELS = ['app', 'mail', 'tg'] as const;
export type EscalationEvent = (typeof ESCALATION_EVENTS)[number];
export type EscalationRecipient = (typeof ESCALATION_RECIPIENTS)[number];
export type EscalationChannel = (typeof ESCALATION_CHANNELS)[number];

/** The number means days for «overdue» and «cert», minutes for «missed» and «viol»; 0 = at once. */
export const createEscalationRuleSchema = z.object({
  event: z.enum(ESCALATION_EVENTS),
  delay: z.number().int().min(0).max(525_600),
  recipient: z.enum(ESCALATION_RECIPIENTS),
  channel: z.enum(ESCALATION_CHANNELS),
  enabled: z.boolean().default(true),
});

export const updateEscalationRuleSchema = createEscalationRuleSchema.omit({ enabled: true }).partial().extend({ enabled: z.boolean().optional() }).refine((value) => Object.keys(value).length > 0, { message: 'Nothing to change' });

export const escalationLogQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(40) });

const row = z.tuple([z.number().int().min(0).max(1), z.number().int().min(0).max(1), z.number().int().min(0).max(1)]);
/** Rows are the five channels, columns: course assigned, deadline near, result of a check. */
export const preferencesSchema = z.object({
  matrix: z.object({ mail: row, tg: row, wa: row, sms: row, app: row }),
});
export type PreferenceMatrix = z.infer<typeof preferencesSchema>['matrix'];

export const DEFAULT_MATRIX: PreferenceMatrix = { mail: [1, 1, 1], tg: [0, 1, 0], wa: [0, 0, 0], sms: [0, 1, 0], app: [1, 1, 1] };
