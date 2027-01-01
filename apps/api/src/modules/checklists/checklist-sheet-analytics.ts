import { analyticsFieldFilter, analyticsFieldPresentation } from '../user-fields/public.js';
import type { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service.js';
import type { FolderActor } from './checklist-folder-tree.js';
import { readPlaces, readSlice } from './checklist-sheet-analytics-lists.js';
import { readOverview } from './checklist-sheet-analytics-overview.js';
import { accessibleAnalyticsSheetIds, analyticsEmployeeFilter } from './checklist-sheet-analytics-scope.js';
import type { ChecklistAnalyticsSliceQuery, ChecklistSheetAnalyticsQuery } from './checklists.schemas.js';

/**
 * PR 459: analytics over several sheets at once (the "Analytics" tab). Separate from getManagerAnalytics so the
 * existing employee analytics pages keep their behaviour; read-only over sessions, results and frozen snapshots.
 */

export { accessibleAnalyticsSheetIds, analyticsEmployeeFilter } from './checklist-sheet-analytics-scope.js';
export { buildSheetAnalytics, type AnalyticsInstance, type QueueRow, type ScaleBlock } from './checklist-sheet-analytics-totals.js';

/** Plain helper (built in ChecklistsService's constructor body, not injected). */
export class ChecklistSheetAnalytics {
  constructor(private readonly prisma: PrismaService) {}

  /** The sheets the viewer may open in the analytics (PR 459 rule), full rows. */
  async accessible(organizationId: string, actor: FolderActor) {
    const [sheets, folders, observed] = await Promise.all([
      this.prisma.checklist.findMany({ where: { organizationId, deletedAt: null }, select: { id: true, title: true, createdBy: true, folderId: true, status: true } }),
      this.prisma.checklistFolder.findMany({ where: { organizationId, deletedAt: null }, select: { id: true, parentId: true, createdBy: true, visibleToStaff: true, accessRoles: true, sharedUserIds: true } }),
      actor.roles.includes('admin') ? Promise.resolve([] as Array<{ instance: { checklistId: string } }>)
        : this.prisma.checklistSession.findMany({ where: { organizationId, observerId: actor.id, deletedAt: null }, select: { instance: { select: { checklistId: true } } } }),
    ]);
    const ids = accessibleAnalyticsSheetIds(sheets, folders, actor, new Set(observed.map((row) => row.instance.checklistId)));
    return sheets.filter((sheet) => ids.has(sheet.id));
  }

  /** The sheets the viewer may pick in the tab, with the number of sessions planned in the period. */
  async listSheets(organizationId: string, actor: FolderActor, userScope: Prisma.UserWhereInput, query: Pick<ChecklistSheetAnalyticsQuery, 'from' | 'to'>) {
    const sheets = await this.accessible(organizationId, actor);
    const sessions = await this.prisma.checklistSession.findMany({
      where: { organizationId, deletedAt: null, status: { not: 'cancelled' }, scheduledAt: { gte: new Date(query.from), lte: new Date(query.to) }, instance: { deletedAt: null, checklistId: { in: sheets.map((sheet) => sheet.id) }, user: userScope } },
      select: { instance: { select: { checklistId: true } } },
    });
    const perSheet = new Map<string, number>();
    for (const session of sessions) perSheet.set(session.instance.checklistId, (perSheet.get(session.instance.checklistId) ?? 0) + 1);
    return sheets.map((sheet) => ({ id: sheet.id, title: sheet.title, status: sheet.status, folderId: sheet.folderId, sessionsInPeriod: perSheet.get(sheet.id) ?? 0 }))
      .sort((a, b) => b.sessionsInPeriod - a.sessionsInPeriod || a.title.localeCompare(b.title));
  }

  /** The sheets, period and employee scope a dashboard query reads: the same for the overview, a slice and the map. */
  private async scope(organizationId: string, actor: FolderActor, userScope: Prisma.UserWhereInput, query: ChecklistSheetAnalyticsQuery) {
    const [accessibleSheets, fieldScope] = await Promise.all([
      this.accessible(organizationId, actor),
      analyticsFieldFilter(this.prisma, organizationId, actor.roles, query.fieldFilters),
    ]);
    const wanted = query.checklistIds?.length ? new Set(query.checklistIds) : null;
    const sheets = accessibleSheets.filter((sheet) => !wanted || wanted.has(sheet.id));
    return {
      sheets,
      titles: new Map(sheets.map((sheet) => [sheet.id, sheet.title])),
      sheetIds: sheets.map((sheet) => sheet.id),
      from: new Date(query.from),
      to: new Date(query.to),
      employeeFilter: analyticsEmployeeFilter(organizationId, query.fieldFilters ? { AND: [userScope, fieldScope] } : userScope, query),
    };
  }

  async slice(organizationId: string, actor: FolderActor, userScope: Prisma.UserWhereInput, query: ChecklistAnalyticsSliceQuery) {
    return readSlice(this.prisma, organizationId, await this.scope(organizationId, actor, userScope, query), query);
  }

  async places(organizationId: string, actor: FolderActor, userScope: Prisma.UserWhereInput, query: ChecklistSheetAnalyticsQuery) {
    return readPlaces(this.prisma, organizationId, await this.scope(organizationId, actor, userScope, query), query);
  }

  async overview(organizationId: string, actor: FolderActor & { locale?: string | null }, userScope: Prisma.UserWhereInput, query: ChecklistSheetAnalyticsQuery, now = new Date()) {
    const [scope, presentation] = await Promise.all([
      this.scope(organizationId, actor, userScope, query),
      query.groupByField ? analyticsFieldPresentation(this.prisma, organizationId, actor, query.groupByField) : undefined,
    ]);
    return readOverview(this.prisma, organizationId, { scope, query, presentation }, now);
  }
}
