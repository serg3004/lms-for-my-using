import { apiRequest } from '../apiClient.js';

/** Plan 28.17: everything kept about one person, and taking the person out of the records. Both ask to confirm first. */
export const exportPersonData = (userId: string) => apiRequest<{ exportedAt: string }>(`/users/${userId}/data-export`);

export const anonymizePerson = (userId: string, remove: boolean) =>
  apiRequest<{ id: string; removed: boolean }>(`/users/${userId}/anonymize`, { method: 'POST', body: JSON.stringify({ remove }) });

/** Access for a term, for one request (a support specialist); `until: null` takes the limit off. */
export type AccessTerm = { until: string | null; ticket: string | null };

export const getAccessTerm = (userId: string) => apiRequest<AccessTerm>(`/users/${userId}/access-term`);

export const setAccessTerm = (userId: string, term: { until: null } | { until: string; ticket: string }) =>
  apiRequest<AccessTerm>(`/users/${userId}/access-term`, { method: 'PUT', body: JSON.stringify(term) });
