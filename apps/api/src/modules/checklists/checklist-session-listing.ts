import { plainText } from '@lms/shared/rich-text';
import { buildSessionSummary, MAX_SUMMARY_OBSERVATIONS } from './checklist-session-summary.js';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { exportLocale, MAX_EXPORT_ROWS, serializeReportCsv, sessionExportRows } from './checklist-report-csv.js';
import { eligibleObserverScope } from './checklist-observer-eligibility.js';
import type { ChecklistSessionParticipantsQuery, ChecklistSessionQuery, ChecklistSessionSummaryQuery } from './checklists.schemas.js';
import { sessionProjectionInclude, presentProjected, type ChecklistSessionViewerContext, applyFeedbackVisibility } from './checklist-session-view.js';
import type { ChecklistSessionReports } from './checklist-session-reports.js';

/** Lists of checks and their exports. */
export class ChecklistSessionListing {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly reports: ChecklistSessionReports,
  ) {}

  /**
   * Participant lookup (PR 292): the admin "new session" wizard's employee/observer pickers.
   * `learner` is scoped the same way session visibility is (tenant-wide for admin, effective team
   * for manager) so a manager can't schedule a session for someone outside their team; `observer`
   * follows the tenant eligibility setting, independently of the learner team scope.
   */
  async listParticipants(organizationId: string, query: ChecklistSessionParticipantsQuery, learnerScope: object, ownObserverId?: string) {
    const searchClause: Prisma.UserWhereInput = query.search
      ? {
          OR: [
            { firstName: { contains: query.search, mode: 'insensitive' } },
            { lastName: { contains: query.search, mode: 'insensitive' } },
            { email: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {};

    const where: Prisma.UserWhereInput = {
      organizationId,
      deletedAt: null,
      status: 'active',
      AND: [searchClause, query.role === 'observer'
        ? { AND: [await eligibleObserverScope(this.prisma, organizationId, query.checklistId ?? null), ...(ownObserverId ? [{ id: ownObserverId }] : [])] }
        : learnerScope],
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: { id: true, firstName: true, lastName: true, email: true, position: true },
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items, page: query.page, pageSize: query.pageSize, total };
  }

  private async buildListWhere(organizationId: string, query: ChecklistSessionQuery, scope: object): Promise<Prisma.ChecklistSessionWhereInput> {
    const matchingChecklistIds = query.search ? (await this.prisma.checklist.findMany({ where: { organizationId }, select: { id: true, title: true } }))
      .filter((sheet) => plainText(sheet.title).toLocaleLowerCase().includes(query.search!.toLocaleLowerCase())).map((sheet) => sheet.id) : [];
    const overdueClause: Prisma.ChecklistSessionWhereInput =
      query.overdueOnly === 'true'
        ? { status: 'scheduled', scheduledAt: { lt: new Date() } }
        : query.overdueOnly === 'false'
          ? { OR: [{ status: { not: 'scheduled' } }, { scheduledAt: null }, { scheduledAt: { gte: new Date() } }] }
          : {};
    const scheduledClause: Prisma.ChecklistSessionWhereInput =
      query.scheduledFrom || query.scheduledTo
        ? {
            scheduledAt: {
              ...(query.scheduledFrom ? { gte: new Date(query.scheduledFrom) } : {}),
              ...(query.scheduledTo ? { lte: new Date(query.scheduledTo) } : {}),
            },
          }
        : {};
    const searchClause: Prisma.ChecklistSessionWhereInput = query.search
      ? {
          OR: [
            { instance: { user: { OR: [{ firstName: { contains: query.search, mode: 'insensitive' } }, { lastName: { contains: query.search, mode: 'insensitive' } }] } } },
            { instance: { checklistId: { in: matchingChecklistIds } } },
          ],
        }
      : {};

    // `scope` (from sessionScope()) may itself set a nested `instance: {...}` clause for a
    // manager's effective-team restriction -- a flat spread here would let a later `instance:`
    // key (checklistId/learnerId filters) silently *replace* rather than narrow it, letting a
    // manager read outside-team sessions by supplying either filter. Combine every clause under
    // `AND` instead so nested `instance`/`OR` keys from different clauses compose, not overwrite.
    return {
      AND: [
        { organizationId, deletedAt: null },
        scope,
        query.status ? { status: query.status } : {},
        query.excludeSessionId ? { id: { not: query.excludeSessionId } } : {},
        query.observerId ? { observerId: query.observerId } : {},
        query.checklistId ? { instance: { checklistId: query.checklistId } } : {},
        query.learnerId ? { instance: { userId: query.learnerId } } : {},
        query.departmentId
          ? { instance: { user: { departmentMemberships: { some: { organizationId, departmentId: query.departmentId, isPrimary: true, effectiveTo: null } } } } }
          : {},
        overdueClause,
        scheduledClause,
        searchClause,
      ],
    };
  }

  async list(organizationId: string, query: ChecklistSessionQuery, scope: object, viewer: ChecklistSessionViewerContext) {
    const where = await this.buildListWhere(organizationId, query, scope);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.checklistSession.findMany({
        where,
        include: sessionProjectionInclude,
        orderBy: query.sort === 'recent' ? [{ startedAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }] : [{ scheduledAt: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.checklistSession.count({ where }),
    ]);

    return {
      items: items.map((item) => applyFeedbackVisibility(presentProjected(item), viewer)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /**
   * PR 336: CSV of the sessions the caller's own list shows for these filters (same `where`, same
   * scope), capped so a runaway export cannot exhaust memory. The export is audited with the filters
   * and the row count, never with the rows themselves.
   */
  async exportCsv(organizationId: string, query: ChecklistSessionQuery, scope: object, actor: { id: string; locale: string | null }) {
    const where = await this.buildListWhere(organizationId, query, scope);
    const items = await this.prisma.checklistSession.findMany({
      where,
      include: sessionProjectionInclude,
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
      take: MAX_EXPORT_ROWS + 1,
    });
    if (items.length > MAX_EXPORT_ROWS) {
      throw new BadRequestException(`The export is limited to ${MAX_EXPORT_ROWS} sessions. Narrow the filters.`);
    }
    const table = sessionExportRows(items.map(presentProjected), exportLocale(actor.locale));
    const format = query.format ?? 'csv';
    await this.auditLog.record({
      organizationId,
      actorId: actor.id,
      action: 'checklist_report.exported',
      targetType: 'checklist_report',
      summary: `Exported ${items.length} checklist sessions to ${format.toUpperCase()}`,
      metadata: { kind: 'sessions', format, rowCount: items.length, filters: { ...query, format: undefined, page: undefined, pageSize: undefined } },
    });
    return { filename: `checklist-sessions-${new Date().toISOString().slice(0, 10)}.csv`, csv: serializeReportCsv(table), rows: table, rowCount: items.length };
  }

  /** PR 373: authorize the whole selection first; a mixed accessible/foreign selection
   * fails atomically. Reuse the report calculation, without fetching raw geolocation. */
  async exportSummary(organizationId: string, query: ChecklistSessionSummaryQuery, scope: object,
    viewer: ChecklistSessionViewerContext, actor: { id: string; locale: string | null; isAdmin: boolean }) {
    if (!query.ids.length || query.ids.length > MAX_SUMMARY_OBSERVATIONS || new Set(query.ids).size !== query.ids.length) {
      throw new BadRequestException('session_summary.observation_limit');
    }
    const exportScope = { AND: [scope, { instance: { deletedAt: null } }] };
    const where = { AND: [{ id: { in: query.ids }, organizationId, deletedAt: null }, exportScope] };
    const selected = await this.prisma.checklistSession.findMany({
      where, select: { id: true, status: true, instance: { select: { checklistId: true } } },
    });
    if (selected.length !== query.ids.length) throw new NotFoundException('Checklist session not found');
    if (selected.some((session) => session.status !== 'completed')) throw new BadRequestException('session_summary.completed_only');
    if (new Set(selected.map((session) => session.instance.checklistId)).size !== 1) throw new BadRequestException('session_summary.one_checklist');
    const reports: Awaited<ReturnType<ChecklistSessionReports['getReport']>>[] = [];
    let inputRows = 0;
    for (const id of query.ids) {
      const report = await this.reports.getReport(id, organizationId, exportScope, viewer, actor, { includeLocation: false });
      if (!report.visible) throw new ForbiddenException('session_summary.hidden');
      inputRows += report.criteria.length + report.groups.length + report.generalInfo.length;
      if (inputRows > MAX_EXPORT_ROWS) throw new BadRequestException('session_summary.row_limit');
      reports.push(report);
    }
    const locale = exportLocale(actor.locale);
    const table = buildSessionSummary(reports, locale);
    // Recheck deletion/scope after loading reports; no partial output or export audit on failure.
    const remaining = await this.prisma.checklistSession.count({ where });
    if (remaining !== query.ids.length) throw new NotFoundException('Checklist session not found');
    await this.auditLog.recordRequired({
      organizationId, actorId: actor.id, action: 'checklist_session.summary_exported', targetType: 'checklist_report',
      summary: `Exported ${reports.length} checklist session summaries`,
      metadata: { sessionIds: table.sessionIds, format: query.format, locale, rowCount: table.rowCount },
    });
    return { ...table, csv: serializeReportCsv(table.rows), filename: `checklist-session-summary-${new Date().toISOString().slice(0, 10)}.${query.format}` };
  }
}
