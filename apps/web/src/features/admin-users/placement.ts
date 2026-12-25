import { apiRequest } from '../../shared/apiClient.js';
import { runBulkAction } from './bulkActions.js';
import type { UserForm, UserFormMode } from './model.js';

/**
 * Stage 28.4: where the person is placed, as the window «Добавить / Редактировать пользователя» asks it: the department (a person who
 * already exists is moved the way the list moves people) and the groups (added and taken out one by one). A department chosen
 * while creating travels with the person itself.
 */
export async function applyPlacement(userId: string, form: UserForm, mode: UserFormMode): Promise<void> {
  if (mode === 'edit' && form.departmentId && form.departmentId !== (form.departmentOriginal ?? '')) {
    const report = await runBulkAction('move', { userIds: [userId] }, { departmentId: form.departmentId });
    const result = report.items[0]?.status;
    if (result !== 'done' && result !== 'unchanged') throw new Error('move');
  }
  const before = new Set(form.groupIdsOriginal ?? []);
  const after = new Set(form.groupIds ?? []);
  for (const id of after) if (!before.has(id)) await apiRequest(`/groups/${encodeURIComponent(id)}/members`, { method: 'POST', body: JSON.stringify({ userId }) });
  for (const id of before) if (!after.has(id)) await apiRequest(`/groups/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' });
}
