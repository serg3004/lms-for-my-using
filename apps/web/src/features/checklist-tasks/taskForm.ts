import type { ChecklistSummary } from '../../shared/api/types.js';

/** The task settings of a sheet as the editor keeps them. */
export type TaskForm = { taskOnFail: boolean; taskDueDays: number; taskAssigneeId: string | null };

export const taskForm = (checklist: Pick<ChecklistSummary, 'taskOnFail' | 'taskDueDays' | 'taskAssigneeId'>): TaskForm => ({
  taskOnFail: checklist.taskOnFail === true, taskDueDays: checklist.taskDueDays ?? 3, taskAssigneeId: checklist.taskAssigneeId ?? null,
});
