import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { analyticsFieldFilter } from '../user-fields/public.js';
import { findScopedEmployees, findSessionRows, findSheetThresholds, type Range, type ScopedEmployee, type Thresholds } from './checklist-manager-analytics-data.js';
import {
  bucketOf, departmentBreakdown, departmentOf, departmentOptionsOf, employeeRowsOf, filterByManager, managerBreakdown,
  managerOptionsOf, managersOf, summaryOf, trendOf, type Band, type Manager,
} from './checklist-manager-analytics-rows.js';
import { managerExportRows, employeeExportRows, exportLocale, MAX_EXPORT_ROWS, serializeReportCsv, viewEmployees } from './checklist-report-csv.js';
import type { ManagerAnalyticsDepartmentRow, ManagerAnalyticsEmployeeRow, ManagerAnalyticsManagerRow } from './checklist-selects.js';
import type { ChecklistAnalyticsQuery, ChecklistManagerAnalyticsExportQuery, ChecklistManagerAnalyticsQuery } from './checklists.schemas.js';

type Bands = { sheets: Map<string, Thresholds>; thresholds: Thresholds };
type Zone = { scoped: ScopedEmployee[]; byManager: ScopedEmployee[]; shown: ScopedEmployee[] };

/** Figures for a manager and their export. */
export class ChecklistManagerAnalytics {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async getAnalytics(organizationId: string, query: ChecklistAnalyticsQuery, userScope: object = {}) {
    const where: Prisma.ChecklistInstanceWhereInput = { organizationId, deletedAt: null, ...userScope, ...(query.checklistId ? { checklistId: query.checklistId } : {}), ...createdWithin(query) };
    const rows = await this.prisma.checklistInstance.findMany({ where, select: { status: true, passed: true, percentage: true, createdAt: true, submittedAt: true, completedAt: true } });
    const counts = Object.fromEntries(['assigned', 'in_progress', 'submitted', 'completed', 'expired'].map((status) => [status, rows.filter((row) => row.status === status).length]));
    const completed = rows.filter((row) => row.status === 'completed');
    const reviewed = completed.filter((row) => row.submittedAt && row.completedAt);
    const average = (values: number[]) => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
    const share = (part: number, whole: number) => (whole ? part / whole : 0);
    return {
      assignmentsTotal: rows.length,
      counts,
      completionRate: share(completed.length, rows.length),
      passRate: share(completed.filter((row) => row.passed).length, completed.length),
      averagePercentage: average(completed.map((row) => row.percentage)),
      expiredRate: share(counts.expired!, rows.length),
      pendingReview: counts.submitted,
      averageCompletionTimeMs: average(completed.filter((row) => row.completedAt).map((row) => row.completedAt!.getTime() - row.createdAt.getTime())),
      averageReviewTimeMs: average(reviewed.map((row) => row.completedAt!.getTime() - row.submittedAt!.getTime())),
    };
  }

  async getManagerAnalytics(
    organizationId: string,
    query: ChecklistManagerAnalyticsQuery,
    userScope: Prisma.UserWhereInput,
    orgThresholds: Thresholds,
    roles: readonly string[] = [],
  ) {
    const fieldScope = await analyticsFieldFilter(this.prisma, organizationId, roles, query.fieldFilters);
    // A view of a single sheet uses its thresholds throughout; averages across sheets are banded by the organization's.
    const sheets = await findSheetThresholds(this.prisma, organizationId);
    const thresholds = (query.checklistId ? sheets.get(query.checklistId) : undefined) ?? orgThresholds;
    // Departments are derived from the already scoped employees (participantLearnerScope), so a manager
    // only ever sees departments of their own zone and never gains admin-level org structure access.
    const scoped = await findScopedEmployees(this.prisma, organizationId, query.fieldFilters ? { AND: [userScope, fieldScope] } : userScope);
    const byManager = filterByManager(scoped, query.managerId);
    const shown = query.departmentId ? byManager.filter((employee) => departmentOf(employee)?.id === query.departmentId) : byManager;
    return this.dashboard(organizationId, query, { scoped, byManager, shown }, { sheets, thresholds });
  }

  private async dashboard(organizationId: string, query: ChecklistManagerAnalyticsQuery, zone: Zone, bands: Bands) {
    const empty = emptyDashboard(zone.scoped, bands.thresholds);
    if (zone.scoped.length === 0) return empty;
    const periods = await this.sessionPeriods(organizationId, query, zone.scoped);
    if (zone.shown.length === 0) return { ...empty, departments: departmentBreakdown(zone.byManager, periods.all) };

    const visible = new Set(zone.shown.map((employee) => employee.id));
    const current = periods.all.filter((session) => visible.has(session.instance.userId));
    const previous = periods.previous.filter((session) => visible.has(session.instance.userId));
    const scored = current.filter((session) => session.instance.status === 'completed' && session.instance.scored);
    const counts: Record<Band, number> = { low: 0, mid: 0, high: 0 };
    for (const session of scored) counts[bucketOf(session.instance, bands.sheets, bands.thresholds)] += 1;
    const rows = employeeRowsOf(zone.shown, current, previous, bands.thresholds);
    const managerByEmployee = new Map<string, Manager[]>(zone.shown.map((employee) => [employee.id,
      managersOf(employee).filter((manager) => !query.managerId || manager.id === query.managerId)]));
    return {
      ...empty,
      summary: summaryOf(zone.shown, rows, current, counts),
      distribution: distributionOf(counts),
      trend: trendOf(scored),
      employees: rows,
      departments: departmentBreakdown(zone.byManager, periods.all),
      managers: managerBreakdown(managerByEmployee, current),
    };
  }

  /** The chosen period and the one of the same length before it, for every scoped employee. */
  private async sessionPeriods(organizationId: string, query: ChecklistManagerAnalyticsQuery, scoped: ScopedEmployee[]) {
    const from = new Date(query.from);
    const to = new Date(query.to);
    const previousFrom = new Date(from.getTime() - (to.getTime() - from.getTime()));
    const filter = { organizationId, userIds: scoped.map((employee) => employee.id), checklistId: query.checklistId };
    const rows = (range: Range) => findSessionRows(this.prisma, filter, range);
    const [all, previous] = await Promise.all([rows({ gte: from, lte: to }), rows({ gte: previousFrom, lte: from })]);
    return { all, previous };
  }

  /**
   * PR 336: CSV of the dashboard's employees table. Runs through getManagerAnalytics() so the scope
   * (participantLearnerScope) and period/checklist/department filters are the dashboard's own, then
   * applies the same search / toggle / sort the page applies. Audited with filters and row count.
   */
  async exportManagerAnalytics(
    ...args: [
      organizationId: string,
      query: ChecklistManagerAnalyticsExportQuery,
      userScope: Prisma.UserWhereInput,
      thresholds: Thresholds,
      actor: { id: string; locale: string | null },
      roles?: readonly string[],
    ]
  ) {
    const [organizationId, query, userScope, thresholds, actor, roles = []] = args;
    const { table: tableKind = 'employees', q, noCompletion, performance, sort, dir, format = 'csv', ...analyticsQuery } = query;
    const { fieldFilters, ...auditableFilters } = analyticsQuery;
    const analytics = await this.getManagerAnalytics(organizationId, { ...auditableFilters, fieldFilters }, userScope, thresholds, roles);
    const employeeRows = tableKind === 'employees' ? viewEmployees(analytics.employees, { q, noCompletion, performance, sort, dir }) : [];
    const rowCount = tableKind === 'managers' ? analytics.managers.length : employeeRows.length;
    if (rowCount > MAX_EXPORT_ROWS) {
      throw new BadRequestException(`The export is limited to ${MAX_EXPORT_ROWS} ${tableKind}. Narrow the filters.`);
    }
    const table = tableKind === 'managers' ? managerExportRows(analytics.managers, exportLocale(actor.locale)) : employeeExportRows(employeeRows, exportLocale(actor.locale));
    await this.auditLog.record({
      organizationId,
      actorId: actor.id,
      action: 'checklist_report.exported',
      targetType: 'checklist_report',
      summary: `Exported ${rowCount} ${tableKind} of the checklist dashboard to ${format.toUpperCase()}`,
      metadata: { kind: tableKind === 'managers' ? 'manager_managers' : 'manager_employees', format, rowCount, filters: performance && tableKind === 'employees' ? { ...auditableFilters, performance } : auditableFilters },
    });
    return { filename: `checklist-${tableKind}-${new Date().toISOString().slice(0, 10)}.csv`, csv: serializeReportCsv(table), rows: table, rowCount };
  }
}

function createdWithin({ from, to }: ChecklistAnalyticsQuery): Prisma.ChecklistInstanceWhereInput {
  if (!from && !to) return {};
  return { createdAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } };
}

const distributionOf = (counts: Record<Band, number>) => [
  { bucket: 'low' as const, count: counts.low },
  { bucket: 'mid' as const, count: counts.mid },
  { bucket: 'high' as const, count: counts.high },
];

function emptyDashboard(scoped: ScopedEmployee[], thresholds: Thresholds) {
  return {
    summary: { totalEmployees: 0, totalSessions: 0, completedSessions: 0, selfCompletedCount: 0, averagePercentage: 0, lowCount: 0, highCount: 0, noCompletionCount: 0 },
    thresholds,
    distribution: distributionOf({ low: 0, mid: 0, high: 0 }),
    trend: [] as { date: string; averagePercentage: number; count: number }[],
    employees: [] as ManagerAnalyticsEmployeeRow[],
    departments: [] as ManagerAnalyticsDepartmentRow[],
    departmentOptions: departmentOptionsOf(scoped),
    managerOptions: managerOptionsOf(scoped),
    managers: [] as ManagerAnalyticsManagerRow[],
  };
}
