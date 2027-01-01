import type { PermissionActionKey } from '@lms/shared/permission-catalog';

/** The catalog actions of a check a person runs alone: start, place, finish (kept apart so `permission-route-map.ts` stays short). */
export const checklistSelfRoutes: Readonly<Record<string, readonly PermissionActionKey[]>> = {
  'ChecklistInstancesController.finishInstance': ['checklist.answer.write'],
  'ChecklistSelfController.recordSelfCheckPlace': ['checklist.answer.write'],
  'ChecklistSelfController.selfCheckPlace': ['checklist.answer.write', 'checklist.session.conduct'],
  'ChecklistsController.startFreeChecklist': ['checklist.free.start'],
  'ChecklistSelfController.signInstance': ['checklist.answer.write', 'checklist.session.conduct'],
  // Plan 28.11 (6, 7): the tasks after a check are for whoever fills or conducts one; the repeat of a sheet is an assignment.
  'ChecklistTasksController.list': ['checklist.answer.write', 'checklist.session.conduct'],
  'ChecklistTasksController.done': ['checklist.answer.write', 'checklist.session.conduct'],
  'ChecklistTasksController.review': ['checklist.answer.write', 'checklist.session.conduct'],
  'ChecklistTasksController.attach': ['checklist.answer.write', 'checklist.session.conduct'],
  'ChecklistTasksController.photo': ['checklist.answer.write', 'checklist.session.conduct'],
  'ChecklistSchedulesController.get': ['checklist.assign'],
  'ChecklistSchedulesController.save': ['checklist.assign'],
  'ChecklistSchedulesController.remove': ['checklist.assign'],
};
