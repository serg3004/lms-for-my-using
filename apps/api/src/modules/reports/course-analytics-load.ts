import type { Prisma } from '@prisma/client';

import { currentTime } from '../../common/clock.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { isOrgWideGrant } from '../auth/public.js';
import { getSubtreeDepartmentIds } from '../departments/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import type { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import { analyticsFieldFilter, analyticsFieldPresentation } from '../user-fields/public.js';
import { buildCourseUserRows, personFilters, settleRows, type CourseAnalyticsInput, type CourseUserRow } from './course-analytics.js';
import { departmentPopulation } from './department-population.js';
import type { CourseAnalyticsQuery } from './reports.schemas.js';

/** Upper bound of (course, user) rows read in one request; the answer says `truncated` when it was hit. */
const COURSE_ANALYTICS_MAX_ROWS = 5000;

export type ReportActor = TeamScopeActor & { locale?: string | null };
export type Scope = { courseId?: string; userId?: string };
type Sources = { prisma: PrismaService; orgAccessScope: OrganizationAccessScopeService };
type UserInfo = { id: string; firstName: string; lastName: string; email: string; createdAt?: Date };
type Expanded = CourseAnalyticsInput['assignments'][number];

function reachOf(actor: ReportActor) {
  const isAdmin = actor.roles.includes('admin') || isOrgWideGrant(actor);
  const isManager = !isAdmin && actor.roles.includes('manager');
  return { isManager, instructorOnly: !isAdmin && !isManager };
}

/** The courses the viewer may read, narrowed by the course filters; an instructor gets only the ones they teach. */
function visibleCourses({ prisma }: Sources, actor: ReportActor, query: CourseAnalyticsQuery, scope: Scope) {
  const organizationId = actor.organizationId;
  const courseWhere: Prisma.CourseWhereInput = {
    organizationId,
    deletedAt: null,
    ...(scope.courseId ? { id: scope.courseId } : {}),
    ...(query.courseIds?.length ? { id: scope.courseId ?? { in: query.courseIds } } : {}),
    ...(reachOf(actor).instructorOnly ? { instructors: { some: { instructorId: actor.id, organizationId, deletedAt: null } } } : {}),
  };
  return prisma.course.findMany({ where: courseWhere, select: { id: true, title: true, status: true, createdAt: true }, orderBy: [{ title: 'asc' }, { id: 'asc' }] });
}

/** Users the viewer may see, narrowed by the department, group and manager filters. */
async function visibleUsers(sources: Sources, actor: ReportActor, query: CourseAnalyticsQuery,
  { userId, fieldScope }: { userId: string | undefined; fieldScope: Prisma.UserWhereInput }): Promise<Prisma.UserWhereInput> {
  const organizationId = actor.organizationId;
  const userAnd: Prisma.UserWhereInput[] = [{ organizationId, deletedAt: null }];
  if (query.fieldFilters) userAnd.push(fieldScope);
  if (reachOf(actor).isManager) userAnd.push(await sources.orgAccessScope.user(actor));
  userAnd.push(...personFilters(organizationId, query, userId));
  if (query.departmentId) {
    const department = { departmentId: query.departmentId, includeDescendants: query.includeDescendants };
    userAnd.push(await departmentPopulation(sources.prisma, organizationId, department));
  }
  if (query.managerId) {
    userAnd.push({
      groupMemberships: {
        some: { organizationId, deletedAt: null, group: { deletedAt: null, managers: { some: { managerId: query.managerId, organizationId, deletedAt: null } } } },
      },
    });
  }
  return { AND: userAnd };
}

function assignmentsOf({ prisma }: Sources, organizationId: string, courseIds: string[], query: CourseAnalyticsQuery) {
  return prisma.assignment.findMany({
    where: {
      organizationId,
      courseId: { in: courseIds },
      deletedAt: null,
      status: { not: 'cancelled' },
      ...(query.from || query.to ? { createdAt: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } } : {}),
    },
    select: { courseId: true, userId: true, groupId: true, departmentId: true, includeDescendants: true, dueAt: true, status: true },
  });
}

type AssignmentRow = Awaited<ReturnType<typeof assignmentsOf>>[number];

async function membersByGroup({ prisma }: Sources, organizationId: string, rows: AssignmentRow[]) {
  const groupIds = [...new Set(rows.flatMap((row) => (row.groupId ? [row.groupId] : [])))];
  const members = groupIds.length === 0 ? [] : await prisma.groupMember.findMany({
    where: { organizationId, groupId: { in: groupIds }, deletedAt: null },
    select: { groupId: true, userId: true },
  });
  const byGroup = new Map<string, string[]>();
  for (const member of members) byGroup.set(member.groupId, [...(byGroup.get(member.groupId) ?? []), member.userId]);
  return byGroup;
}

const departmentKey = (row: AssignmentRow) => `${row.departmentId}:${row.includeDescendants}`;

async function membersByDepartment({ prisma }: Sources, organizationId: string, rows: AssignmentRow[]) {
  const byDepartment = new Map<string, string[]>();
  for (const row of rows.filter((assignment) => assignment.departmentId)) {
    if (byDepartment.has(departmentKey(row))) continue;
    const departmentIds = row.includeDescendants ? await getSubtreeDepartmentIds(prisma, [row.departmentId!], organizationId) : [row.departmentId!];
    const memberships = await prisma.departmentMembership.findMany({
      where: { organizationId, departmentId: { in: departmentIds }, isPrimary: true, effectiveTo: null },
      select: { userId: true },
    });
    byDepartment.set(departmentKey(row), memberships.map((membership) => membership.userId));
  }
  return byDepartment;
}

/** Every assignment as (course, person) pairs: a group or a department stands for its people. */
async function expandAssignments(sources: Sources, organizationId: string, rows: AssignmentRow[]) {
  const groups = await membersByGroup(sources, organizationId, rows);
  const departments = await membersByDepartment(sources, organizationId, rows);
  const expanded: Expanded[] = [];
  for (const row of rows) {
    const userIds = row.userId ? [row.userId] : row.groupId ? groups.get(row.groupId) ?? [] : departments.get(departmentKey(row)) ?? [];
    for (const userId of userIds) expanded.push({ courseId: row.courseId, userId, dueAt: row.dueAt, completed: row.status === 'completed' });
  }
  return expanded;
}

/** Keeps the first COURSE_ANALYTICS_MAX_ROWS (course, person) pairs, with every assignment of the kept ones. */
function capPairs(rows: Expanded[]) {
  const seen = new Set<string>();
  let truncated = false;
  const limited = rows.filter((row) => {
    const pair = `${row.courseId}:${row.userId}`;
    if (seen.has(pair)) return true;
    if (seen.size >= COURSE_ANALYTICS_MAX_ROWS) { truncated = true; return false; }
    seen.add(pair);
    return true;
  });
  return { limited, truncated };
}

/** What the people did in those courses: lessons, published tests, progress, attempts and certificates. */
function activityOf({ prisma }: Sources, organizationId: string, { courseIds, userIds }: { courseIds: string[]; userIds: string[] }) {
  return Promise.all([
    prisma.lesson.findMany({ where: { organizationId, courseId: { in: courseIds }, deletedAt: null, status: 'published' }, select: { id: true, courseId: true } }),
    prisma.assessmentPlacement.findMany({ where: { organizationId, longreadBlockId: null, courseId: { in: courseIds }, deletedAt: null, assessment: { deletedAt: null, status: 'published' } }, select: { assessmentId: true, courseId: true } }),
    prisma.progress.findMany({
      where: { organizationId, courseId: { in: courseIds }, userId: { in: userIds }, deletedAt: null },
      select: { courseId: true, userId: true, lessonId: true, status: true, createdAt: true, completedAt: true },
    }),
    prisma.assessmentAttempt.findMany({
      where: { organizationId, userId: { in: userIds }, deletedAt: null, countsTowardResults: true, longreadRevisionId: null, courseId: { in: courseIds }, assessment: { deletedAt: null, status: 'published' } },
      select: { assessmentId: true, courseId: true, userId: true, status: true, percentage: true, score: true, passed: true, startedAt: true, completedAt: true },
    }),
    prisma.certificate.findMany({
      where: { organizationId, courseId: { in: courseIds }, userId: { in: userIds }, deletedAt: null },
      select: { courseId: true, userId: true, status: true, issuedAt: true },
    }),
  ]);
}

async function courseUserRows(sources: Sources, organizationId: string, assignments: Expanded[], userIds: string[]) {
  const courseIds = [...new Set(assignments.map((row) => row.courseId))];
  const [lessons, assessments, progress, attempts, certificates] = await activityOf(sources, organizationId, { courseIds, userIds });
  return buildCourseUserRows({ now: currentTime(), assignments, lessons, progress,
    assessments: assessments.flatMap(({ assessmentId, courseId }) => courseId ? [{ id: assessmentId, courseId }] : []),
    attempts, certificates: certificates.flatMap(({ courseId, ...certificate }) => courseId ? [{ ...certificate, courseId }] : []) });
}

/** The (course, employee) rows of every analytics read, with the people behind them. */
export async function loadAnalytics(sources: Sources, actor: ReportActor, query: CourseAnalyticsQuery, scope: Scope) {
  const { prisma } = sources;
  const organizationId = actor.organizationId;
  const [fieldScope, presentation] = await Promise.all([
    analyticsFieldFilter(prisma, organizationId, actor.roles, query.fieldFilters),
    query.groupByField ? analyticsFieldPresentation(prisma, organizationId, actor, query.groupByField) : undefined,
  ]);
  const fieldOf = async (userIds: string[]) => presentation ? { label: presentation.label, values: await presentation.values(userIds) } : undefined;

  const courses = await visibleCourses(sources, actor, query, scope);
  const empty = { courses, rows: [] as CourseUserRow[], users: new Map<string, UserInfo>(), archived: new Set<string>(), truncated: false, field: await fieldOf([]) };
  if (courses.length === 0) return empty;

  const userWhere = await visibleUsers(sources, actor, query, { userId: scope.userId, fieldScope });
  const assignmentRows = await assignmentsOf(sources, organizationId, courses.map((course) => course.id), query);
  const expanded = await expandAssignments(sources, organizationId, assignmentRows);
  const candidateIds = [...new Set(expanded.map((row) => row.userId))];
  if (candidateIds.length === 0) return empty;

  const userRows = await prisma.user.findMany({
    where: { AND: [userWhere, { id: { in: candidateIds } }] },
    select: { id: true, firstName: true, lastName: true, email: true, createdAt: true, status: true },
  });
  const users = new Map<string, UserInfo>(userRows.map((user) => [user.id, { id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, createdAt: user.createdAt }]));
  const { limited, truncated } = capPairs(expanded.filter((row) => users.has(row.userId)));
  const userIds = [...new Set(limited.map((row) => row.userId))];
  if (userIds.length === 0) return { ...empty, truncated };

  const rows = await courseUserRows(sources, organizationId, limited, userIds);
  const archived = settleRows(rows, userRows);
  return { courses, rows, users, archived, truncated, field: await fieldOf(userIds) };
}
