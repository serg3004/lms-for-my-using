import { apiRequest } from '../apiClient.js';

/** Stage 27.17: the channels of one person and the escalation rules of the organization (API: `/notification-preferences`, `/escalation/...`). */

export const ESCALATION_EVENTS = ['overdue', 'missed', 'viol', 'cert'] as const;
export const ESCALATION_RECIPIENTS = ['head', 'admin', 'user', 'deputy'] as const;
export const ESCALATION_CHANNELS = ['app', 'mail', 'tg'] as const;
export type EscalationEvent = (typeof ESCALATION_EVENTS)[number];
export type EscalationRecipient = (typeof ESCALATION_RECIPIENTS)[number];
export type EscalationChannel = (typeof ESCALATION_CHANNELS)[number];

export type EscalationRule = { id: string; event: EscalationEvent; delay: number; recipient: EscalationRecipient; channel: EscalationChannel; enabled: boolean; createdAt: string };
type EscalationRuleInput = Pick<EscalationRule, 'event' | 'delay' | 'recipient' | 'channel'> & { enabled?: boolean };
export type EscalationLogItem = {
  id: string;
  event: EscalationEvent;
  channel: EscalationChannel;
  status: 'sent' | 'skipped' | 'failed';
  reason: string | null;
  data: { name?: string; title?: string; date?: string; score?: number | null };
  recipientName: string | null;
  createdAt: string;
};
type EscalationRunResult = { checked: number; sent: number; skipped: number; failed: number };

export const CHANNEL_KEYS = ['mail', 'tg', 'wa', 'sms', 'app'] as const;
export type ChannelKey = (typeof CHANNEL_KEYS)[number];
/** Each row: course assigned, deadline near, result of a check (1 = on). */
export type PreferenceMatrix = Record<ChannelKey, [number, number, number]>;

const json = (body: unknown) => ({ body: JSON.stringify(body) });

export const listEscalationRules = (signal?: AbortSignal) => apiRequest<{ items: EscalationRule[] }>('/escalation/rules', { signal }).then((result) => result.items);
export const createEscalationRule = (input: EscalationRuleInput) => apiRequest<EscalationRule>('/escalation/rules', { method: 'POST', ...json(input) });
export const updateEscalationRule = (id: string, input: Partial<EscalationRuleInput>) => apiRequest<EscalationRule>(`/escalation/rules/${id}`, { method: 'PATCH', ...json(input) });
export const deleteEscalationRule = (id: string) => apiRequest<null>(`/escalation/rules/${id}`, { method: 'DELETE' });
export const listEscalationLog = (signal?: AbortSignal) => apiRequest<{ items: EscalationLogItem[] }>('/escalation/log?limit=40', { signal }).then((result) => result.items);
export const runEscalation = () => apiRequest<EscalationRunResult>('/escalation/run', { method: 'POST' });
export const getNotificationPreferences = (signal?: AbortSignal) => apiRequest<{ matrix: PreferenceMatrix }>('/notification-preferences', { signal }).then((result) => result.matrix);
export const saveNotificationPreferences = (matrix: PreferenceMatrix) => apiRequest<{ matrix: PreferenceMatrix }>('/notification-preferences', { method: 'PUT', ...json({ matrix }) }).then((result) => result.matrix);
