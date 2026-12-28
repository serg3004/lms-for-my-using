import { analyticsFieldFilter, analyticsFieldPresentation } from '../user-fields/public.js';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { currentTime } from '../../common/clock.js';
import { observeReport } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { isOrgWideGrant } from '../auth/public.js';
import { MAX_EXPORT_ROWS, serializeReportCsv } from '../checklists/public.js';
import { getSubtreeDepartmentIds } from '../departments/public.js';
import { ManagerTeamScope, type TeamScopeActor } from '../manager-team-scope/public.js';
import { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import {
  buildCourseUserRows,
  personFilters,
  summarizeCourses,
  summarizeUser,
  type CourseAnalyticsInput,
  type CourseUserRow,
} from './course-analytics.js';
import { coursesExportRows, courseExportRows, exportLocale, SHEET_NAMES, userExportRows } from './course-analytics-export.js';
import type { CourseAnalyticsExportQuery, CourseAnalyticsQuery } from './reports.schemas.js';

/** Upper bound of (course, user) rows read in one request; the answer says `truncated` when it was hit. */
export const COURSE_ANALYTICS_MAX_ROWS = 5000;

type ReportActor = TeamScopeActor & { locale?: string | null };

type Scope = { courseId?: string; userId?: string };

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

  private async load(actor: ReportActor, query: CourseAnalyticsQuery, scope: Scope) {
    const organizationId = actor.organizationId;
    const [fieldScope, presentation] = await Promise.all([
      analyticsFieldFilter(this.prisma, organizationId, actor.roles, query.fieldFilters),
      query.groupByField ? analyticsFieldPresentation(this.prisma, organizationId, actor, query.groupByField) : undefined,
    ]);
    const isAdmin = actor.roles.includes('admin') || isOrgWideGrant(actor);
    const isManager = !isAdmin && actor.roles.includes('manager');
    const instructorOnly = !isAdmin && !isManager;

    const courseWhere: Prisma.CourseWhereInput = {
      organizationId,
      deletedAt: null,
      ...(scope.courseId ? { id: scope.courseId } : {}),
      ...(query.courseIds?.length ? { id: scope.courseId ?? { in: query.courseIds } } : {}),
      ...(instructorOnly ? { instructors: { some: { instructorId: actor.id, organizationId, deletedAt: null } } } : {}),
    };
    const courses = await this.prisma.course.findMany({ where: courseWhere, select: { id: true, title: true, status: true, createdAt: true }, orderBy: [{ title: 'asc' }, { id: 'asc' }] });
    const empty = { courses, rows: [] as CourseUserRow[], users: new Map<string, UserInfo>(), archived: new Set<string>(), truncated: false, field: presentation ? { label: presentation.label, values: await presentation.values([]) } : undefined };
    if (courses.length === 0) return empty;
    const courseIds = courses.map((course) => course.id);

    // Users the viewer may see, narrowed by the department, group and manager filters.
    const userAnd: Prisma.UserWhereInput[] = [{ organizationId, deletedAt: null }];
    if (query.fieldFilters) userAnd.push(fieldScope);
    if (isManager) userAnd.push(await this.orgAccessScope.user(actor));
    userAnd.push(...personFilters(organizationId, query, scope.userId));
    if (query.departmentId) userAnd.push(await this.departmentPopulation(organizationId, query.departmentId, query.includeDescendants));
    if (query.managerId) {
      userAnd.push({
        groupMemberships: {
          some: { organizationId, deletedAt: null, group: { deletedAt: null, managers: { some: { managerId: query.managerId, organizationId, deletedAt: null } } } },
        },
      });
    }
    const userWhere: Prisma.UserWhereInput = { AND: userAnd };

    const assignmentRows = await this.prisma.assignment.findMany({
      where: {
        organizationId,
        courseId: { in: courseIds },
        deletedAt: null,
        status: { not: 'cancelled' },
        ...(query.from || query.to ? { createdAt: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } } : {}),
      },
      select: { courseId: true, userId: true, groupId: true, departmentId: true, includeDescendants: true, dueAt: true, status: true },
    });

    const groupIds = [...new Set(assignmentRows.flatMap((row) => (row.groupId ? [row.groupId] : [])))];
    const members = groupIds.length === 0 ? [] : await this.prisma.groupMember.findMany({
      where: { organizationId, groupId: { in: groupIds }, deletedAt: null },
      select: { groupId: true, userId: true },
    });
    const membersByGroup = new Map<string, string[]>();
    for (const member of members) membersByGroup.set(member.groupId, [...(membersByGroup.get(member.groupId) ?? []), member.userId]);

    const departmentAssignments = assignmentRows.filter((row) => row.departmentId);
    const usersByDepartmentAssignment = new Map<string, string[]>();
    for (const row of departmentAssignments) {
      const mapKey = `${row.departmentId}:${row.includeDescendants}`;
      if (usersByDepartmentAssignment.has(mapKey)) continue;
      const departmentIds = row.includeDescendants ? await getSubtreeDepartmentIds(this.prisma, [row.departmentId!], organizationId) : [row.departmentId!];
      const memberships = await this.prisma.departmentMembership.findMany({
        where: { organizationId, departmentId: { in: departmentIds }, isPrimary: true, effectiveTo: null },
        select: { userId: true },
      });
      usersByDepartmentAssignment.set(mapKey, memberships.map((membership) => membership.userId));
    }

    const expanded: CourseAnalyticsInput['assignments'][number][] = [];
    for (const row of assignmentRows) {
      const userIds = row.userId ? [row.userId] : row.groupId ? membersByGroup.get(row.groupId) ?? [] : usersByDepartmentAssignment.get(`${row.departmentId}:${row.includeDescendants}`) ?? [];
      for (const userId of userIds) expanded.push({ courseId: row.courseId, userId, dueAt: row.dueAt, completed: row.status === 'completed' });
    }
    const candidateIds = [...new Set(expanded.map((row) => row.userId))];
    if (candidateIds.length === 0) return empty;

    const userRows = await this.prisma.user.findMany({
      where: { AND: [userWhere, { id: { in: candidateIds } }] },
      select: { id: true, firstName: true, lastName: true, email: true, createdAt: true, status: true },
    });
    const archived = new Set(userRows.filter((user) => user.status === 'archived').map((user) => user.id));
    const users = new Map<string, UserInfo>(userRows.map((user) => [user.id, { id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, createdAt: user.createdAt }]));
    const allowed = expanded.filter((row) => users.has(row.userId));
    const seen = new Set<string>();
    let truncated = false;
    const limited = allowed.filter((row) => {
      const pair = `${row.courseId}:${row.userId}`;
      if (seen.has(pair)) return true;
      if (seen.size >= COURSE_ANALYTICS_MAX_ROWS) { truncated = true; return false; }
      seen.add(pair);
      return true;
    });
    const userIds = [...new Set(limited.map((row) => row.userId))];
    const pairCourseIds = [...new Set(limited.map((row) => row.courseId))];
    if (userIds.length === 0) return { ...empty, truncated };

    const [lessons, assessments, progress, attempts, certificates] = await Promise.all([
      this.prisma.lesson.findMany({ where: { organizationId, courseId: { in: pairCourseIds }, deletedAt: null, status: 'published' }, select: { id: true, courseId: true } }),
      this.prisma.assessmentPlacement.findMany({ where: { organizationId, longreadBlockId: null, courseId: { in: pairCourseIds }, deletedAt: null, assessment: { deletedAt: null, status: 'published' } }, select: { assessmentId: true, courseId: true } }),
      this.prisma.progress.findMany({
        where: { organizationId, courseId: { in: pairCourseIds }, userId: { in: userIds }, deletedAt: null },
        select: { courseId: true, userId: true, lessonId: true, status: true, createdAt: true, completedAt: true },
      }),
      this.prisma.assessmentAttempt.findMany({
        where: { organizationId, userId: { in: userIds }, deletedAt: null, countsTowardResults: true, longreadRevisionId: null, courseId: { in: pairCourseIds }, assessment: { deletedAt: null, status: 'published' } },
        select: { assessmentId: true, courseId: true, userId: true, status: true, percentage: true, score: true, passed: true, startedAt: true, completedAt: true },
      }),
      this.prisma.certificate.findMany({
        where: { organizationId, courseId: { in: pairCourseIds }, userId: { in: userIds }, deletedAt: null },
        select: { courseId: true, userId: true, status: true, issuedAt: true },
      }),
    ]);

    const rows = buildCourseUserRows({ now: currentTime(), assignments: limited, lessons, progress,
      assessments: assessments.flatMap(({ assessmentId, courseId }) => courseId ? [{ id: assessmentId, courseId }] : []),
      attempts, certificates });
    // A dismissed person is not late with anything: their results stay, the «overdue» mark goes.
    for (const row of rows) if (archived.has(row.userId)) row.overdue = false;
    rows.sort((a, b) => `${users.get(a.userId)?.lastName ?? ''}${users.get(a.userId)?.firstName ?? ''}`.localeCompare(`${users.get(b.userId)?.lastName ?? ''}${users.get(b.userId)?.firstName ?? ''}`, 'ru') || a.courseId.localeCompare(b.courseId));
    const field = presentation ? { label: presentation.label, values: await presentation.values(userIds) } : undefined;
    return { courses, rows, users, archived, truncated, field };
  }

  private async departmentPopulation(organizationId: string, departmentId: string, includeDescendants: boolean): Promise<Prisma.UserWhereInput> {
    const department = await this.prisma.department.findFirst({ where: { id: departmentId, organizationId }, select: { id: true } });
    if (!department) throw new NotFoundException('Department not found');
    const departmentIds = includeDescendants ? await getSubtreeDepartmentIds(this.prisma, [departmentId], organizationId) : [departmentId];
    return { departmentMemberships: { some: { organizationId, departmentId: { in: departmentIds }, isPrimary: true, effectiveTo: null } } };
  }
}

type UserInfo = { id: string; firstName: string; lastName: string; email: string; createdAt?: Date };
