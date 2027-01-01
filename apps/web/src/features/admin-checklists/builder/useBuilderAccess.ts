import type { ChecklistSummary } from '../../../shared/api/types.js';
import { useOptionalSession } from '../../../shared/session.js';

/** What the person who opened the sheet may do with it (the server enforces every rule too). */
export function useBuilderAccess(checklist: ChecklistSummary) {
  const currentUser = useOptionalSession()?.currentUser;
  const admin = currentUser?.roles.includes('admin') ?? false;
  // PR 362в: the creator and admins decide who may edit; everyone else sees the sheet read-only when it is closed.
  const canManageEditAccess = !currentUser || admin || checklist.createdBy === currentUser.id;
  return {
    roles: currentUser?.roles,
    // PR 366: only an administrator switches a checklist to or from the free-access mode.
    canSwitchAccessMode: !currentUser || admin,
    // PR 367: only an administrator saves a sheet as a template of the organization.
    canManageTemplates: admin,
    canManageEditAccess,
    canEdit: canManageEditAccess || (checklist.allowEditByAll ?? true),
  };
}
