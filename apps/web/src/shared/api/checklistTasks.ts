import { apiDownloadRequest, apiRequest } from '../apiClient.js';

/** Plan 28.11 (6): a task made of a criterion that did not pass. */
export type ChecklistTask = {
  id: string; instanceId: string; title: string; note: string | null; assigneeName: string; checklistTitle: string; dueAt: string;
  status: 'open' | 'done' | 'accepted'; resolution: string | null; reviewComment: string | null; hasPhoto: boolean; canResolve: boolean; canReview: boolean;
};

const base = (id: string) => `/checklist-tasks/${encodeURIComponent(id)}`;
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export const listChecklistTasks = () => apiRequest<ChecklistTask[]>('/checklist-tasks');
export const resolveChecklistTask = (id: string, resolution: string) => apiRequest<ChecklistTask>(`${base(id)}/done`, post({ resolution }));
export const reviewChecklistTask = (id: string, input: { accept: boolean; comment?: string }) => apiRequest<ChecklistTask>(`${base(id)}/review`, post(input));
export function attachChecklistTaskPhoto(id: string, file: File) {
  const form = new FormData();
  form.append('file', file);
  return apiRequest<ChecklistTask>(`${base(id)}/photo`, { method: 'POST', body: form });
}
export const getChecklistTaskPhotoBlob = async (id: string) => (await apiDownloadRequest(`${base(id)}/photo`)).blob;
