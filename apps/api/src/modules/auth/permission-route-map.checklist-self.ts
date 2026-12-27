import type { PermissionActionKey } from '@lms/shared/permission-catalog';

/** The catalog actions of a check a person runs alone: start, place, finish (kept apart so `permission-route-map.ts` stays short). */
export const checklistSelfRoutes: Readonly<Record<string, readonly PermissionActionKey[]>> = {
  'ChecklistsController.finishInstance': ['checklist.answer.write'],
  'ChecklistSelfController.recordSelfCheckPlace': ['checklist.answer.write'],
  'ChecklistSelfController.selfCheckPlace': ['checklist.answer.write', 'checklist.session.conduct'],
  'ChecklistsController.startFreeChecklist': ['checklist.free.start'],
};
