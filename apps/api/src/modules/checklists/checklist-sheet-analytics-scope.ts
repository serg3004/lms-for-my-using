import type { Prisma } from '@prisma/client';

import { visibleFolderIds, type FolderActor, type FolderNode } from './checklist-folder-tree.js';

// Who and what an analytics viewer may count: the sheets open to them and the employees in their filters.

export const MAX_INSTANCES = 5000;

/** The sheets, period and employee filter one dashboard query reads. */
export type AnalyticsScope = {
  sheets: Array<{ id: string; title: string }>;
  titles: Map<string, string>;
  sheetIds: string[];
  from: Date;
  to: Date;
  employeeFilter: Prisma.UserWhereInput;
};

/** A sheet is open to an analytics viewer when an administrator, its author, an observer of a session on it, or it lies where the list shows it to the viewer. */
export function accessibleAnalyticsSheetIds(
  sheets: ReadonlyArray<{ id: string; createdBy: string | null; folderId: string | null }>,
  folders: readonly FolderNode[],
  actor: FolderActor,
  observedSheetIds: ReadonlySet<string>,
): Set<string> {
  if (actor.roles.includes('admin')) return new Set(sheets.map((sheet) => sheet.id));
  const visible = visibleFolderIds(folders, actor);
  return new Set(sheets.filter((sheet) =>
    sheet.createdBy === actor.id || observedSheetIds.has(sheet.id) || sheet.folderId === null || visible.has(sheet.folderId)).map((sheet) => sheet.id));
}

/** The employee scope of an analytics read: the viewer's own scope plus the optional department and manager filters. */
export function analyticsEmployeeFilter(organizationId: string, userScope: Prisma.UserWhereInput, query: { departmentId?: string; departmentIds?: string[]; employeeIds?: string[]; managerId?: string }): Prisma.UserWhereInput {
  return {
    AND: [
      userScope,
      ...(query.employeeIds?.length ? [{ id: { in: query.employeeIds } }] : []),
      ...(query.departmentIds?.length ? [{ departmentMemberships: { some: { organizationId, isPrimary: true, effectiveTo: null, departmentId: { in: query.departmentIds } } } }] : []),
      ...(query.departmentId ? [{ departmentMemberships: { some: { organizationId, isPrimary: true, effectiveTo: null, departmentId: query.departmentId } } }] : []),
      ...(query.managerId && query.managerId !== 'unassigned' ? [{ departmentMemberships: { some: { organizationId, isPrimary: true, effectiveTo: null, department: { managers: { some: { organizationId, userId: query.managerId, type: { in: ['DIRECT', 'FUNCTIONAL'] as ('DIRECT' | 'FUNCTIONAL')[] }, isPrimary: true, effectiveTo: null } } } } } }] : []),
      ...(query.managerId === 'unassigned' ? [{ departmentMemberships: { none: { organizationId, isPrimary: true, effectiveTo: null, department: { managers: { some: { organizationId, isPrimary: true, effectiveTo: null } } } } } }] : []),
    ],
  };
}
