/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import { AuditLogService } from '../modules/audit-log/public.js';
import type { BackgroundJobBackend } from '../modules/background-jobs/public.js';
import { WorkplacesService } from '../modules/workplaces/public.js';
import { AdminHomeService } from '../modules/reports/admin-home.service.js';
import { SystemStatusService } from '../modules/reports/system-status.service.js';
import { BiExportService } from '../modules/reports/bi-export.service.js';
import { CourseAnalyticsService } from '../modules/reports/course-analytics.service.js';
import { ProgressReportService } from '../modules/reports/progress-report.service.js';
import { ReportLibraryService } from '../modules/reports/report-library.service.js';
import { ShellCountersService } from '../modules/reports/shell-counters.service.js';
import type { UploadService } from '../modules/upload/public.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

/** Stage 27.13 against a real database: the home page of an administrator, the tiles of «Единый дашборд» and the key of a BI tool. */
describe('administrator home and BI export — database (stage 27.13)', () => {
  const prisma = new PrismaService();
  const analytics = new CourseAnalyticsService(prisma);
  const progress = new ProgressReportService(prisma, analytics);
  const upload = { checkReadiness: async () => 'disabled' } as unknown as UploadService;
  const jobs = { getOperationalStatus: async () => ({ status: 'ok', waiting: 2, active: 1, delayed: 0, failed: 0, deadLetter: 0 }) } as unknown as BackgroundJobBackend;
  const home = new AdminHomeService(prisma, analytics, progress, new WorkplacesService(prisma, { record: async () => undefined } as never), new SystemStatusService(prisma, upload, jobs));
  const bi = new BiExportService(prisma, home, new ReportLibraryService(prisma, progress), new AuditLogService(prisma));
  let databaseReady = false;
  let org: string, foreignOrg: string;
  let admin: CurrentUser, ann: CurrentUser, ben: CurrentUser, foreignAdmin: CurrentUser;
  let sales: string, courseA: string, assignmentLate: string;

  async function person(role: 'admin' | 'learner', name: string, organizationId = org, status: 'active' | 'invited' = 'active'): Promise<CurrentUser> {
    const user = await prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.test`, firstName: name, lastName: 'Home', passwordHash: 'unused', status } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
    return { ...user, roles: [role] };
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect(); databaseReady = true;
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Home Org', slug: `home-${randomUUID()}` } })).id;
    foreignOrg = (await prisma.organization.create({ data: { name: 'Foreign Home', slug: `fhome-${randomUUID()}` } })).id;
    admin = await person('admin', 'Admin'); ann = await person('learner', 'Ann'); ben = await person('learner', 'Ben'); await person('learner', 'Invited', org, 'invited');
    foreignAdmin = await person('admin', 'Foreign', foreignOrg);
    sales = (await prisma.department.create({ data: { organizationId: org, name: 'Sales' } })).id;
    await prisma.position.create({ data: { organizationId: org, code: 'cashier', title: 'Cashier' } });
    for (const user of [ann, ben]) await prisma.departmentMembership.create({ data: { organizationId: org, departmentId: sales, userId: user.id, isPrimary: true } });
    courseA = (await prisma.course.create({ data: { organizationId: org, title: 'Safety', slug: `a-${randomUUID()}`, status: 'published' } })).id;
    await prisma.course.create({ data: { organizationId: org, title: 'Draft', slug: `d-${randomUUID()}`, status: 'draft' } });
    const past = new Date(Date.now() - 3 * 86_400_000), soon = new Date(Date.now() + 2 * 86_400_000);
    await prisma.assignment.create({ data: { organizationId: org, courseId: courseA, userId: ann.id, status: 'completed', dueAt: soon } });
    assignmentLate = (await prisma.assignment.create({ data: { organizationId: org, courseId: courseA, userId: ben.id, status: 'assigned', dueAt: past } })).id;
  });
  afterEach(async () => {
    if (!databaseReady || !org) return;
    const organizations = { in: [org, foreignOrg] };
    await prisma.biAccessToken.deleteMany({ where: { organizationId: organizations } });
    await prisma.auditLog.deleteMany({ where: { organizationId: organizations } });
    await prisma.assignment.deleteMany({ where: { organizationId: organizations } });
    await prisma.departmentMembership.deleteMany({ where: { organizationId: organizations } });
    await prisma.department.deleteMany({ where: { organizationId: organizations } });
    await prisma.position.deleteMany({ where: { organizationId: organizations } });
    await prisma.course.deleteMany({ where: { organizationId: organizations } });
    await prisma.membership.deleteMany({ where: { organizationId: organizations } });
    await prisma.user.deleteMany({ where: { organizationId: organizations } });
    await prisma.organization.deleteMany({ where: { id: organizations } });
  });

  it('builds the home page of the organization only', async () => {
    const data = await home.home(admin, {});
    expect(data.onboarding).toEqual({ structure: true, people: true, course: true, assignment: true });
    expect(data.kpi.users).toMatchObject({ total: 4, last30: 4 });
    expect(data.kpi.users.spark).toHaveLength(30);
    expect(data.kpi.courses).toEqual({ total: 2, published: 1 });
    expect(data.kpi.completion.percent).toBe(50);
    expect(data.attention).toMatchObject({ invitedUsers: 1, overdue: 1, draftCourses: 1, outOfZone: 0, overdueAssignmentIds: [assignmentLate] });
    expect(data.funnel).toMatchObject({ assigned: 2, passed: 1 });
    expect(data.departments).toEqual([expect.objectContaining({ name: 'Sales', assigned: 2, percent: 50 })]);
    expect(data.deadlines.map((row) => [row.name, row.overdue])).toEqual([['Home Ben', true]]);
    expect(data.series.assignments.reduce((sum, point) => sum + point.value, 0)).toBe(2);
    expect(data.heatmap.departments.map((row) => row.name)).toEqual(['Sales']);

    const foreign = await home.home(foreignAdmin, {});
    expect(foreign.kpi.users.total).toBe(1);
    expect(foreign.onboarding).toEqual({ structure: false, people: false, course: false, assignment: false });
    expect(foreign.attention.overdueAssignmentIds).toEqual([]);
  });

  it('stops waiting for the work of an archived person, without losing what they did', async () => {
    await prisma.user.update({ where: { id: ben.id }, data: { status: 'archived' } });
    const data = await home.home(admin, {});
    expect(data.attention).toMatchObject({ overdue: 0, overdueAssignmentIds: [] });
    expect(data.deadlines).toEqual([]);
    expect(data.funnel).toMatchObject({ assigned: 2, passed: 1 });
    expect((await bi.summary(admin)).tiles.overdue).toBe(0);
    expect((await new ShellCountersService(prisma).counters(org)).overdueAssignments).toBe(0);
  });

  it('reports six checks and never throws', async () => {
    const status = await home.systemStatus(admin);
    expect(status.checks.map((check) => check.key)).toEqual(['api', 'database', 'storage', 'mail', 'antivirus', 'jobs']);
    expect(status.checks.find((check) => check.key === 'database')?.state).toBe('ok');
    expect(status.checks.find((check) => check.key === 'storage')?.state).toBe('off');
    expect(status.checks.find((check) => check.key === 'jobs')).toMatchObject({ state: 'ok', detail: '3' });
  });

  it('counts the tiles and builds the four data sets', async () => {
    const summary = await bi.summary(admin);
    expect(summary.tiles).toMatchObject({ completion: 50, overdue: 1, checksClean: null, checksViolations: 0, outOfZone: 0, readings: 0, certificates: 0, employees: 4 });
    for (const dataset of ['learning', 'checks', 'structure', 'summary'] as const) {
      const set = await bi.dataset(admin, dataset, 'ru');
      expect(set.csv.split('\n')[0]).toContain(set.head[0]!);
      expect(set.filename).toMatch(new RegExp(`^bi-${dataset}-`));
    }
    expect((await bi.dataset(admin, 'learning', 'en')).rows.map((row) => row[0])).toEqual(['Home Ben', 'Home Ann']);
    expect((await bi.dataset(admin, 'summary', 'en')).rows).toHaveLength(8);
  });

  it('makes a key once, reads with it, and stops after a new key or switching off', async () => {
    expect(await bi.access(admin)).toMatchObject({ enabled: false, hint: null });
    const first = await bi.enable(admin);
    expect(first.key.startsWith('lmsbi_')).toBe(true);
    expect(await prisma.biAccessToken.count({ where: { organizationId: org } })).toBe(1);
    expect(JSON.stringify(await prisma.biAccessToken.findMany({ where: { organizationId: org } }))).not.toContain(first.key);
    expect(await bi.access(admin)).toMatchObject({ enabled: true, hint: first.hint });

    const actor = await bi.actorForKey(`Bearer ${first.key}`);
    expect(actor.organizationId).toBe(org);
    expect((await bi.dataset(actor, 'learning', 'ru')).rows).toHaveLength(2);
    expect((await bi.access(admin)).lastUsedAt).not.toBeNull();

    const second = await bi.enable(admin);
    await expect(bi.actorForKey(`Bearer ${first.key}`)).rejects.toBeInstanceOf(UnauthorizedException);
    expect((await bi.actorForKey(`Bearer ${second.key}`)).organizationId).toBe(org);
    expect(await bi.access(foreignAdmin)).toMatchObject({ enabled: false });

    await bi.disable(admin);
    await expect(bi.actorForKey(`Bearer ${second.key}`)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(bi.actorForKey(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(bi.actorForKey('Bearer nonsense')).rejects.toBeInstanceOf(UnauthorizedException);
    const actions = (await prisma.auditLog.findMany({ where: { organizationId: org }, select: { action: true } })).map((row) => row.action).sort();
    expect(actions).toEqual(['bi_access.disabled', 'bi_access.enabled', 'bi_access.enabled']);
  });
});
