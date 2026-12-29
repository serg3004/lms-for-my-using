import { apiRequest } from '../apiClient.js';
import type { BulkChecklistTarget } from './checklists.js';

export type ScheduleTarget = BulkChecklistTarget & { name?: string | null };

export type ChecklistScheduleInput = {
  active: boolean;
  frequency: 'weekly' | 'monthly';
  /** 1 is Monday, 7 is Sunday. */
  weekdays: number[];
  monthDay: number | null;
  time: string;
  timezone: string;
  dueHours: number;
  targets: ScheduleTarget[];
};

export type ChecklistSchedule = ChecklistScheduleInput & { lastRunAt: string | null; lastCreated: number | null; lastFailed: boolean; nextRunOn: string | null };

const path = (checklistId: string) => `/checklists/${encodeURIComponent(checklistId)}/schedule`;

export function getChecklistSchedule(checklistId: string) {
  return apiRequest<{ schedule: ChecklistSchedule | null }>(path(checklistId));
}

export function saveChecklistSchedule(checklistId: string, input: ChecklistScheduleInput) {
  // The names are for the screen only: the server takes the kind and the id.
  const targets = input.targets.map((target) => (target.type === 'manager_team' ? { type: target.type } : { type: target.type, id: target.id }));
  return apiRequest<{ schedule: ChecklistSchedule }>(path(checklistId), { method: 'PUT', body: JSON.stringify({ ...input, targets }) });
}

export function listScheduleGroups() {
  return apiRequest<Array<{ id: string; name: string; status?: string }>>('/groups');
}
