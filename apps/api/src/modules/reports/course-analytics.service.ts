import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { observeReport } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { isOrgWideGrant } from '../auth/public.js';
import { MAX_EXPORT_ROWS, serializeReportCsv } from '../checklists/public.js';
import { ManagerTeamScope, type TeamScopeActor } from '../manager-team-scope/public.js';
import { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import { loadAnalytics, type ReportActor, type Scope } from './course-analytics-load.js';
import { summarizeCourses, summarizeUser, type CourseUserRow } from './course-analytics.js';
import { coursesExportRows, courseExportRows, exportLocale, SHEET_NAMES, userExportRows } from './course-analytics-export.js';
import type { CourseAnalyticsExportQuery, CourseAnalyticsQuery } from './reports.schemas.js';

/**
 * PR 473: course and user analytics. Admin sees the whole organization, a manager only their team
 * (the same scope as the existing reports), an instructor only the courses they teach.
 */
@Injectable()
export class CourseAnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teamScope: ManagerTeamScope = new ManagerTeamScope(),
    private readonly orgAccessScope: OrganizationAccessScopeService = new OrganizationAccessScopeService(prisma, teamScope),
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  async getCourses(actor: ReportActor, query: CourseAnalyticsQuery) {
    return observeReport('course_analytics', () => this.getCoursesObserved(actor, query));
  }

  private async getCoursesObserved(actor: ReportActor, query: CourseAnalyticsQuery) {
    const data = await this.load(actor, query, {});
    const summaries = summarizeCourses(data.rows);
    const grouped = new Map<string | null, { label: string; rows: CourseUserRow[] }>();
    if (data.field) {
      for (const row of data.rows) {
        const value = data.field.values.get(row.userId);
        const key = value?.key ?? null;
        let bucket = grouped.get(key);
        if (!bucket) {
          bucket = { label: value?.label ?? '', rows: [] };
          grouped.set(key, bucket);
        }
        bucket.rows.push(row);
      }
    }
    const titles = new Map(data.courses.map((course) => [course.id, course.title]));
    return {
      period: { from: query.from ?? null, to: query.to ?? null },
      durationBasis: 'calendar' as const,
      truncated: data.truncated,
      courses: data.field
        ? [...grouped].flatMap(([groupKey, group]) => summarizeCourses(group.rows).map((summary) => ({
          ...summary, title: titles.get(summary.courseId) ?? '', fieldLabel: group.label, groupKey,
        })))
        : summaries.map((summary) => ({ ...summary, title: titles.get(summary.courseId) ?? '' })),
      ...(data.field ? { fieldColumn: data.field.label } : {}),
      filterOptions: await this.filterOptions(actor),
      courseOptions: data.courses.map((course) => ({ id: course.id, title: course.title })),
    };
  }

  /**
   * PR 475: the current view of the screen as a table for CSV/XLSX. The rows come from the same read operations as the
   * screen (same scope, same filters), so the file never holds what the viewer cannot see; a read cut by the row
   * limit is refused instead of exported half-empty.
   */
  async export(actor: TeamScopeActor & { locale?: string | null; timezone?: string | null }, query: CourseAnalyticsExportQuery) {
    return observeReport('course_analytics_export', () => this.exportObserved(actor, query));
  }

  private async exportObserved(actor: TeamScopeActor & { locale?: string | null; timezone?: string | null }, query: CourseAnalyticsExportQuery) {
    const locale = exportLocale(actor.locale);
    const filters = { ...query };
    let table: Array<Array<string | number>>;
    let rowCount: number;
    let truncated: boolean;
    if (query.view === 'courses') {
      const data = await this.getCourses(actor, filters);
      table = coursesExportRows(data.courses, locale, data.fieldColumn);
      rowCount = data.courses.length;
      truncated = data.truncated;
    } else if (query.view === 'course') {
      const data = await this.getCourseReport(actor, query.courseId!, filters);
      table = courseExportRows(data.rows, locale, actor.timezone, data.fieldColumn);
      rowCount = data.rows.length;
      truncated = data.truncated;
    } else {
      const data = await this.getUserReport(actor, query.userId!, filters);
      table = userExportRows(data.rows, locale, actor.timezone, data.fieldColumn);
      rowCount = data.rows.length;
      truncated = data.truncated;
    }
    if (truncated || rowCount > MAX_EXPORT_ROWS) throw new BadRequestException(`The export is limited to ${MAX_EXPORT_ROWS} rows. Narrow the filters.`);
    await this.auditLog.record({
      organizationId: actor.organizationId,
      actorId: actor.id,
      action: 'course_report.exported',
      targetType: 'course_report',
      summary: `Exported ${rowCount} rows of the course analytics (${query.view}) to ${query.format.toUpperCase()}`,
      // Counts and filter ids only: no names or results go into the log.
      metadata: { kind: `course_analytics_${query.view}`, format: query.format, rowCount, filters: { from: query.from, to: query.to, departmentId: query.departmentId, groupId: query.groupId, managerId: query.managerId, courseIds: query.courseIds, courseId: query.courseId, userId: query.userId } },
    });
    return { filename: `course-analytics-${query.view}-${new Date().toISOString().slice(0, 10)}.csv`, sheetName: SHEET_NAMES[query.view][locale], csv: serializeReportCsv(table), rows: table, rowCount };
  }

  /** Choices for the department, group and manager filters; an instructor has none (they see only their courses). */
  async filterOptions(actor: TeamScopeActor) {
    const organizationId = actor.organizationId;
    const isAdmin = actor.roles.includes('admin') || isOrgWideGrant(actor);
    const isManager = !isAdmin && actor.roles.includes('manager');
    if (!isAdmin && !isManager) return { departments: [], groups: [], managers: [] };
    const [departments, groups] = await Promise.all([
      isAdmin
        ? this.prisma.department.findMany({ where: { organizationId, status: 'active' }, select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 500 })
        : Promise.resolve([]),
      this.prisma.group.findMany({
        where: { organizationId, deletedAt: null, status: 'active', ...this.teamScope.group(actor) },
        select: { id: true, name: true, managers: { where: { deletedAt: null }, select: { manager: { select: { id: true, firstName: true, lastName: true } } } } },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: 500,
      }),
    ]);
    const managers = new Map<string, string>();
    for (const group of groups) {
      for (const { manager } of group.managers) managers.set(manager.id, [manager.lastName, manager.firstName].filter(Boolean).join(' '));
    }
    return {
      departments,
      groups: groups.map((group) => ({ id: group.id, name: group.name })),
      managers: [...managers].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    };
  }

  async getCourseReport(actor: ReportActor, courseId: string, query: CourseAnalyticsQuery) {
    return observeReport('course_report', () => this.getCourseReportObserved(actor, courseId, query));
  }

  private async getCourseReportObserved(actor: ReportActor, courseId: string, query: CourseAnalyticsQuery) {
    const data = await this.load(actor, query, { courseId });
    const course = data.courses.find((candidate) => candidate.id === courseId);
    if (!course) throw new NotFoundException('Course not found');
    const [summary] = summarizeCourses(data.rows);
    return {
      period: { from: query.from ?? null, to: query.to ?? null },
      durationBasis: 'calendar' as const,
      truncated: data.truncated,
      course: { id: course.id, title: course.title },
      summary: summary ?? null,
      ...(data.field ? { fieldColumn: data.field.label } : {}),
      rows: data.rows.map((row) => ({ ...row, ...(data.field ? { fieldLabel: data.field.values.get(row.userId)?.label ?? '' } : {}), user: data.users.get(row.userId) ?? null })),
    };
  }

  async getUserReport(actor: ReportActor, userId: string, query: CourseAnalyticsQuery) {
    return observeReport('user_report', () => this.getUserReportObserved(actor, userId, query));
  }

  private async getUserReportObserved(actor: ReportActor, userId: string, query: CourseAnalyticsQuery) {
    const isManager = !actor.roles.includes('admin') && !isOrgWideGrant(actor) && actor.roles.includes('manager');
    const user = await this.prisma.user.findFirst({
      where: { AND: [{ id: userId, organizationId: actor.organizationId, deletedAt: null }, ...(isManager ? [await this.orgAccessScope.user(actor)] : [])] },
      select: { id: true, firstName: true, lastName: true, email: true },
    });
    if (!user) throw new NotFoundException('User not found');
    const data = await this.load(actor, query, { userId });
    const titles = new Map(data.courses.map((course) => [course.id, course.title]));
    return {
      period: { from: query.from ?? null, to: query.to ?? null },
      durationBasis: 'calendar' as const,
      truncated: data.truncated,
      user,
      summary: summarizeUser(data.rows),
      ...(data.field ? { fieldColumn: data.field.label } : {}),
      rows: data.rows.map((row) => ({ ...row, ...(data.field ? { fieldLabel: data.field.values.get(row.userId)?.label ?? '' } : {}), courseTitle: titles.get(row.courseId) ?? '' })),
    };
  }

  /** Stage 27.12: the (course, employee) rows of the analysis of progress: the same scope and filters as every analytics read. */
  loadRows(actor: ReportActor, query: CourseAnalyticsQuery) {
    return this.load(actor, query, {});
  }
  private load(actor: ReportActor, query: CourseAnalyticsQuery, scope: Scope) {
    return loadAnalytics({ prisma: this.prisma, orgAccessScope: this.orgAccessScope }, actor, query, scope);
  }
}
