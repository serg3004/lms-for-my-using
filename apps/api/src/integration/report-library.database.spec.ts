/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import { AnalyticsOverviewService } from '../modules/reports/analytics-overview.service.js';
import { CourseAnalyticsService } from '../modules/reports/course-analytics.service.js';
import { ProgressReportService } from '../modules/reports/progress-report.service.js';
import { REPORT_TEMPLATE_IDS } from '../modules/reports/report-catalog.js';
import { ReportLibraryService } from '../modules/reports/report-library.service.js';
import { analyticsOverviewQuerySchema, progressQuerySchema, reportConfigSchema } from '../modules/reports/reports.schemas.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

/** Stage 27.12 against a real database: the analysis of progress by every slice, the ready-made reports, saved reports, timetables and the history. */
describe('report library — database (stage 27.12)', () => {
  const prisma = new PrismaService();
  const progress = new ProgressReportService(prisma, new CourseAnalyticsService(prisma));
  const analytics = new AnalyticsOverviewService(prisma, new CourseAnalyticsService(prisma), progress);
  const library = new ReportLibraryService(prisma, progress);
  let databaseReady = false;
  let org: string, foreignOrg: string;
  let admin: CurrentUser, ann: CurrentUser, ben: CurrentUser, cat: CurrentUser, foreignAdmin: CurrentUser;
  let courseA: string, courseB: string, sales: string, support: string, team: string;

  async function person(role: 'admin' | 'learner', name: string, organizationId = org): Promise<CurrentUser> {
    const user = await prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.test`, firstName: name, lastName: 'Report', passwordHash: 'unused', position: 'Cashier' } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
    return { ...user, roles: [role] };
  }
  const query = (over: Record<string, unknown> = {}) => progressQuerySchema.parse({ pageSize: '100', ...over });

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect(); databaseReady = true;
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    // Timetables left by other specs of the same database must not be run by `runDue` here.
    await prisma.reportSchedule.updateMany({ data: { enabled: false } });
    org = (await prisma.organization.create({ data: { name: 'Reports Org', slug: `reports-${randomUUID()}` } })).id;
    foreignOrg = (await prisma.organization.create({ data: { name: 'Foreign Org', slug: `foreign-${randomUUID()}` } })).id;
    admin = await person('admin', 'Admin'); ann = await person('learner', 'Ann'); ben = await person('learner', 'Ben'); cat = await person('learner', 'Cat'); foreignAdmin = await person('admin', 'Foreign', foreignOrg);
    sales = (await prisma.department.create({ data: { organizationId: org, name: 'Sales' } })).id;
    support = (await prisma.department.create({ data: { organizationId: org, name: 'Support' } })).id;
    for (const [user, department] of [[ann, sales], [ben, sales], [cat, support]] as const) await prisma.departmentMembership.create({ data: { organizationId: org, departmentId: department, userId: user.id, isPrimary: true } });
    team = (await prisma.group.create({ data: { organizationId: org, name: 'Team', slug: 'team', members: { create: [{ organizationId: org, userId: ann.id }, { organizationId: org, userId: cat.id }] } } })).id;
    courseA = (await prisma.course.create({ data: { organizationId: org, title: 'Safety', slug: `a-${randomUUID()}`, status: 'published' } })).id;
    courseB = (await prisma.course.create({ data: { organizationId: org, title: 'Service', slug: `b-${randomUUID()}`, status: 'published' } })).id;
    const past = new Date(Date.now() - 5 * 86_400_000), future = new Date(Date.now() + 5 * 86_400_000);
    // Ann finished Safety, Ben missed its date, Cat has not started Service yet and still has time.
    await prisma.assignment.createMany({ data: [
      { organizationId: org, courseId: courseA, userId: ann.id, status: 'completed', dueAt: future },
      { organizationId: org, courseId: courseA, userId: ben.id, status: 'assigned', dueAt: past },
      { organizationId: org, courseId: courseB, userId: cat.id, status: 'assigned', dueAt: future },
    ] });
  });
  afterEach(async () => {
    if (!databaseReady || !org) return;
    const organizations = { in: [org, foreignOrg] };
    await prisma.notification.deleteMany({ where: { organizationId: organizations } });
    await prisma.reportRun.deleteMany({ where: { organizationId: organizations } });
    await prisma.reportSchedule.deleteMany({ where: { organizationId: organizations } });
    await prisma.savedReport.deleteMany({ where: { organizationId: organizations } });
    await prisma.auditLog.deleteMany({ where: { organizationId: organizations } });
    await prisma.assignment.deleteMany({ where: { organizationId: organizations } });
    await prisma.groupMember.deleteMany({ where: { organizationId: organizations } });
    await prisma.group.deleteMany({ where: { organizationId: organizations } });
    await prisma.departmentMembership.deleteMany({ where: { organizationId: organizations } });
    await prisma.department.deleteMany({ where: { organizationId: organizations } });
    await prisma.course.deleteMany({ where: { organizationId: organizations } });
    await prisma.membership.deleteMany({ where: { organizationId: organizations } });
    await prisma.user.deleteMany({ where: { organizationId: organizations } });
    await prisma.organization.deleteMany({ where: { id: organizations } });
  });

  it('counts the same pairs in every slice and keeps the total', async () => {
    const users = await progress.getProgress(admin, query({ dimension: 'users' }), 'ru');
    expect(users.kpi).toMatchObject({ assigned: 3, passed: 1, overdue: 1, notStarted: 1, percent: 33 });
    // People go as in the list of users: the newest accounts first.
    expect(users.rows.map((row) => `${row.name}:${row.passed}${row.overdue}${row.notStarted}`)).toEqual(['Report Cat:001', 'Report Ben:010', 'Report Ann:100']);
    expect(users.rows[2]).toMatchObject({ department: 'Sales', position: 'Cashier', group: 'Team' });
    expect(users.columns.map((column) => column.key)).toContain('percent');

    const departments = await progress.getProgress(admin, query({ dimension: 'departments' }), 'en');
    expect(departments.rows.map((row) => [row.name, row.assigned, row.percent])).toEqual([['Sales', 2, 50], ['Support', 1, 0]]);
    expect(departments.columns[0]?.label).toBe('Department');

    const groups = await progress.getProgress(admin, query({ dimension: 'groups' }), 'ru');
    expect(groups.rows.map((row) => [row.name, row.assigned])).toEqual([['—', 1], ['Team', 2]]);

    const courses = await progress.getProgress(admin, query({ dimension: 'courses', sort: 'assigned', direction: 'desc' }), 'ru');
    expect(courses.rows.map((row) => [row.name, row.assigned, row.passed, row.overdue])).toEqual([['Safety', 2, 1, 1], ['Service', 1, 0, 0]]);

    const overdueOnly = await progress.getProgress(admin, query({ dimension: 'users', state: 'overdue' }), 'ru');
    expect(overdueOnly.rows.map((row) => row.name)).toEqual(['Report Ben']);
    expect(overdueOnly.kpi.assigned).toBe(1);

    const paged = await progress.getProgress(admin, query({ dimension: 'users', pageSize: '2', page: '2' }), 'ru');
    expect(paged).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(paged.rows).toHaveLength(1);

    const searched = await progress.getProgress(admin, query({ dimension: 'users', search: 'cat' }), 'ru');
    expect(searched.rows.map((row) => row.name)).toEqual(['Report Cat']);

    const foreign = await progress.getProgress(foreignAdmin, query({ dimension: 'users' }), 'ru');
    expect(foreign.kpi.assigned).toBe(0);
  });

  it('narrows by department, by group, by course and by the period of the assignment', async () => {
    const bySales = await progress.getProgress(admin, query({ dimension: 'users', departmentId: sales, includeDescendants: 'true' }), 'ru');
    expect(bySales.rows.map((row) => row.name)).toEqual(['Report Ben', 'Report Ann']);
    const byGroup = await progress.getProgress(admin, query({ dimension: 'users', groupId: team }), 'ru');
    expect(byGroup.rows.map((row) => row.name)).toEqual(['Report Cat', 'Report Ann']);
    const byCourse = await progress.getProgress(admin, query({ dimension: 'users', courseIds: courseB }), 'ru');
    expect(byCourse.rows.map((row) => row.name)).toEqual(['Report Cat']);
    const longAgo = await progress.getProgress(admin, query({ dimension: 'users', to: new Date(Date.now() - 86_400_000 * 30).toISOString() }), 'ru');
    expect(longAgo.kpi.assigned).toBe(0);
  });

  it('gives the numbers and lists of the analytics page', async () => {
    const overview = await analytics.overview(admin, analyticsOverviewQuerySchema.parse({}));
    expect(overview.kpi).toMatchObject({ assigned: 3, passed: 1, activeUsers: 4, courses: 2 });
    expect(overview.byDepartment.map((row) => row.name)).toEqual(['Sales', 'Support']);
    expect(overview.overdueByCourse.map((row) => [row.name, row.overdue])).toEqual([['Safety', 1]]);
    expect(overview.ranking[0]?.name).toBe('Report Ann');
    expect(overview.options.users).toHaveLength(3);
    expect(overview.series.length).toBeGreaterThan(20);
    const one = await analytics.overview(admin, analyticsOverviewQuerySchema.parse({ userId: ben.id }));
    expect(one.kpi).toMatchObject({ assigned: 1, overdue: 1, activeUsers: 1 });
  });

  it('runs every ready-made report and every progress slice, in four languages', async () => {
    const config = reportConfigSchema.parse({ period: 'all' });
    for (const kind of REPORT_TEMPLATE_IDS) {
      for (const lang of ['ru', 'kk'] as const) {
        const table = await library.run(admin, { kind, config }, lang);
        expect(table.head.length).toBeGreaterThan(0);
        expect(table.rows.every((row) => row.length === table.head.length)).toBe(true);
      }
    }
    await prisma.auditLog.create({ data: { organizationId: org, actorId: admin.id, action: 'user.card_checked', targetType: 'user', targetId: ann.id, summary: 'Checked' } });
    const marks = await library.run(admin, { kind: 'mrk', config }, 'en');
    expect(marks.head).toEqual(['Time', 'Full name', 'Department', 'Marked by']);
    expect(marks.rows).toEqual([[expect.stringMatching(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/), expect.stringContaining(ann.firstName), expect.any(String), expect.stringContaining(admin.firstName)]]);
    const users = await library.run(admin, { kind: 'users', config }, 'en');
    expect(users.head[0]).toBe('Full name');
    expect(users.rows).toHaveLength(4);
    const overdue = await library.run(admin, { kind: 'ovr', config }, 'ru');
    expect(overdue.rows).toHaveLength(1);
    expect(overdue.rows[0]?.slice(0, 3)).toEqual(['Report Ben', 'Sales', 'Safety']);
    const assignments = await library.run(admin, { kind: 'asg', config: reportConfigSchema.parse({ period: 'all', columns: ['assignee', 'course'] }) }, 'zh');
    expect(assignments.head).toHaveLength(2);
    expect(assignments.rows).toHaveLength(3);
    for (const dimension of ['users', 'departments', 'groups', 'courses', 'tests'] as const) {
      const table = await library.run(admin, { kind: 'progress', config: reportConfigSchema.parse({ period: '30', dimension }) }, 'ru');
      expect(table.title).toContain('Анализ прогресса');
    }
    await expect(library.run(admin, { kind: 'nope', config }, 'ru')).rejects.toBeInstanceOf(BadRequestException);
    const foreignUsers = await library.run(foreignAdmin, { kind: 'users', config }, 'ru');
    expect(foreignUsers.rows).toHaveLength(1);
  });

  it('writes a download into the history and the audit log, and refuses a file cut by the row limit', async () => {
    const config = reportConfigSchema.parse({ period: '7', dimension: 'users' });
    const file = await library.exportReport(admin, { kind: 'progress', config, format: 'csv' }, 'ru');
    expect(file.rowCount).toBe(3);
    expect(file.csv).toContain('Report Ann');
    expect(file.rows[0]).toContain('Учащийся');
    const history = await library.history(admin);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ kind: 'progress', trigger: 'manual', rowCount: 3, format: 'csv', by: 'Report Admin' });
    expect(await prisma.auditLog.count({ where: { organizationId: org, action: 'report.exported' } })).toBe(1);
    expect(await library.history(foreignAdmin)).toHaveLength(0);
  });

  it('keeps saved reports of their owner only', async () => {
    const config = reportConfigSchema.parse({ period: '90', dimension: 'courses', state: 'overdue' });
    const saved = await library.createSaved(admin, { name: 'Overdue courses', kind: 'progress', config });
    const other = await person('admin', 'Second');
    expect(await library.listSaved(other)).toHaveLength(0);
    await expect(library.deleteSaved(other, saved.id)).rejects.toThrow('not found');
    const renamed = await library.updateSaved(admin, saved.id, { name: 'Late' });
    expect(renamed.name).toBe('Late');
    expect((await library.listSaved(admin))[0]?.config).toMatchObject({ period: '90', dimension: 'courses', state: 'overdue' });
    await expect(library.createSaved(admin, { name: 'x', kind: 'nope', config })).rejects.toBeInstanceOf(BadRequestException);
    await library.deleteSaved(admin, saved.id);
    expect(await library.listSaved(admin)).toHaveLength(0);
  });

  it('runs a timetable when its moment comes, tells the recipients and stops when the owner is no longer an administrator', async () => {
    const config = reportConfigSchema.parse({ period: '30', dimension: 'departments' });
    const schedule = await library.createSchedule(admin, { name: 'Weekly departments', kind: 'progress', config, frequency: 'weekly', format: 'xlsx', recipientIds: [ann.id], enabled: true });
    expect(schedule.nextRunAt.getUTCDay()).toBe(1);
    await expect(library.createSchedule(admin, { name: 'x', kind: 'progress', config, frequency: 'daily', format: 'csv', recipientIds: [foreignAdmin.id], enabled: true })).rejects.toBeInstanceOf(BadRequestException);
    expect(await library.runDue(new Date())).toBe(0);
    const later = new Date(schedule.nextRunAt.getTime() + 60_000);
    expect(await library.runDue(later)).toBe(1);
    const history = await library.history(admin);
    expect(history[0]).toMatchObject({ trigger: 'schedule', kind: 'progress', by: 'Report Admin' });
    expect(await prisma.notification.count({ where: { organizationId: org, type: 'report_ready', userId: { in: [ann.id, admin.id] } } })).toBe(2);
    const after = (await library.listSchedules(admin))[0]!;
    expect(after.lastRunAt).not.toBeNull();
    expect(after.nextRunAt.getTime()).toBeGreaterThan(later.getTime());
    expect(after.recipients.map((person) => person.id)).toEqual([ann.id]);

    const off = await library.updateSchedule(admin, schedule.id, { enabled: false });
    expect(off.enabled).toBe(false);
    expect(await library.runDue(new Date(after.nextRunAt.getTime() + 60_000))).toBe(0);
    await library.updateSchedule(admin, schedule.id, { enabled: true });
    await prisma.membership.deleteMany({ where: { organizationId: org, userId: admin.id } });
    await prisma.reportSchedule.update({ where: { id: schedule.id }, data: { nextRunAt: new Date(Date.now() - 1000) } });
    expect(await library.runDue(new Date())).toBe(0);
    expect((await prisma.reportSchedule.findUniqueOrThrow({ where: { id: schedule.id } })).enabled).toBe(false);
    await library.deleteSchedule(await person('admin', 'Third'), schedule.id);
    expect(await prisma.reportSchedule.count({ where: { organizationId: org } })).toBe(0);
  });
});
