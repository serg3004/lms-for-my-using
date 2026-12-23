import { apiRequest } from '../apiClient.js';

/** Stage 28.1: the red numbers of the sidebar and the storage strip (API: `/reports/shell-counters`, administrator only). */
export type ShellCounters = {
  invitedUsers: number;
  overdueAssignments: number;
  reviewsPending: number;
  storage: { usedBytes: number; limitBytes: number };
};

export function getShellCounters(signal?: AbortSignal) {
  return apiRequest<ShellCounters>('/reports/shell-counters', signal ? { signal } : undefined);
}
