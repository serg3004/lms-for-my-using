import type { ChecklistSummary } from '../../shared/api/types.js';

/** What a sheet does with what did not pass, as the editor keeps it: the task to fix it and the lesson about it. */
export type TaskForm = {
  taskOnFail: boolean; taskDueDays: number; taskAssigneeId: string | null;
  remedialLongreadId: string | null; remedialDueDays: number; remedialRecheck: boolean;
};

export const taskForm = (checklist: Pick<ChecklistSummary, keyof TaskForm>): TaskForm => ({
  taskOnFail: checklist.taskOnFail === true, taskDueDays: checklist.taskDueDays ?? 3, taskAssigneeId: checklist.taskAssigneeId ?? null,
  remedialLongreadId: checklist.remedialLongreadId ?? null, remedialDueDays: checklist.remedialDueDays ?? 7, remedialRecheck: checklist.remedialRecheck !== false,
});
