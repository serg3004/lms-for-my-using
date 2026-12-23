import { apiRequest } from '../apiClient.js';

/** Stage 28.1: the red numbers of the sidebar and the storage strip (API: `/reports/shell-counters`, administrator only). */
export type ShellCounters = {
  invitedUsers: number;
  overdueAssignments: number;
  reviewsPending: number;
  storage: { usedBytes: number; limitBytes: number };
};

function count(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

/** The answer is checked, not trusted: a missing or foreign shape gives zeros and no storage strip (limit 0). */
export function readShellCounters(raw: unknown): ShellCounters {
  const data = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof ShellCounters, unknown>>;
  const storage = (typeof data.storage === 'object' && data.storage !== null ? data.storage : {}) as Partial<ShellCounters['storage']>;
  return {
    invitedUsers: count(data.invitedUsers),
    overdueAssignments: count(data.overdueAssignments),
    reviewsPending: count(data.reviewsPending),
    storage: { usedBytes: count(storage.usedBytes), limitBytes: count(storage.limitBytes) },
  };
}

export async function getShellCounters(signal?: AbortSignal) {
  return readShellCounters(await apiRequest<unknown>('/reports/shell-counters', signal ? { signal } : undefined));
}
