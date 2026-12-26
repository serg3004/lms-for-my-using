import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { deleteAssignment, sendAssignmentReminders, updateAssignmentDue } from '../../shared/api/assignmentActions.js';
import { useToast } from '../../shared/learning.js';
import { isOpenAssignment, type AssignmentRow, type AssignmentStatus } from './model.js';

const DAY_MS = 86_400_000;

/** The actions of the list (remind, change status or date, delete): each one tells the result and reloads the list. */
export function useAssignmentActions(reload: () => unknown) {
  const { t } = useTranslation();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<string>, after?: () => void) {
    setBusy(true);
    try {
      toast.show(await action());
      after?.();
    } catch {
      toast.show(t('admin.assignmentsView.actionError', 'The action failed. Try again.'), 'error');
    } finally {
      setBusy(false);
    }
    await reload();
  }

  const remind = (ids: string[], after?: () => void) => void run(async () => {
    const { sent } = await sendAssignmentReminders(ids);
    return sent > 0 ? t('admin.assignmentsView.reminded', 'Reminders sent: {{n}}', { n: sent }) : t('admin.assignmentsView.nothingToRemind', 'Nothing to remind: the chosen assignments are already closed');
  }, after);

  const setStatus = (ids: string[], status: AssignmentStatus, after?: () => void) => void run(async () => {
    await Promise.all(ids.map((id) => apiRequest(`/assignments/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify({ status }) })));
    return t('admin.assignmentsView.done', 'Done: {{n}}', { n: ids.length });
  }, after);

  /** Moves the due date of the open assignments by `days` (from today when they have none). */
  const shiftDue = (rows: AssignmentRow[], days: number, after?: () => void) => void run(async () => {
    const results = await Promise.allSettled(rows.filter(isOpenAssignment).map((row) => updateAssignmentDue(row.id, new Date((row.dueAt ? new Date(row.dueAt).getTime() : Date.now()) + days * DAY_MS).toISOString())));
    return t('admin.assignmentsView.dueMoved', 'Due date changed: {{n}}', { n: results.filter((result) => result.status === 'fulfilled').length });
  }, after);

  const remove = (ids: string[], after?: () => void) => void run(async () => {
    await Promise.all(ids.map(deleteAssignment));
    return t('admin.assignmentsView.deleted', 'Deleted: {{n}}', { n: ids.length });
  }, after);

  return { busy, toast, remind, setStatus, shiftDue, remove };
}

export type AssignmentActions = ReturnType<typeof useAssignmentActions>;
