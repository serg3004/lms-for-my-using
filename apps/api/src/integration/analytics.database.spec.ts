/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import { builderConfigSchema, dashboardsSchema } from '../modules/reports/analytics.schemas.js';
import { AnalyticsService } from '../modules/reports/analytics.service.js';
import { CourseAnalyticsService } from '../modules/reports/course-analytics.service.js';
import { ProgressReportService } from '../modules/reports/progress-report.service.js';
import { ReportLibraryService } from '../modules/reports/report-library.service.js';
import { reportConfigSchema } from '../modules/reports/reports.schemas.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

/** Stage 28.6 against a real database: the report builder, the dashboards of a person, and the report sent to one person. */
describe('analytics — database (stage 28.6)', () => {
  const prisma = new PrismaService();
  const analytics = new CourseAnalyticsService(prisma);
  const service = new AnalyticsService(prisma, analytics);
  const library = new ReportLibraryService(prisma, new ProgressReportService(prisma, analytics));
  let ready = false;
  let org: string, foreignOrg: string;
  let admin: CurrentUser, teacher: CurrentUser, ann: CurrentUser, ben: CurrentUser, foreignAdmin: CurrentUser;

  async function person(role: 'admin' | 'instructor' | 'learner', name: string, organizationId = org): Promise<CurrentUser> {
    const user = await prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.test`, firstName: name, lastName: 'Builder', passwordHash: 'unused', position: 'Cashier' } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
    return { ...user, roles: [role] };
  }
  const config = (over: Record<string, unknown>) => builderConfigSchema.parse({ ds: 'assign', measure: 'count', dim: 'course', ...over });

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect(); ready = true;
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    await prisma.reportSchedule.updateMany({ data: { enabled: false } });
    org = (await prisma.organization.create({ data: { name: 'Builder Org', slug: `builder-${randomUUID()}` } })).id;
    foreignOrg = (await prisma.organization.create({ data: { name: 'Foreign Org', slug: `foreign-${randomUUID()}` } })).id;
    admin = await person('admin', 'Admin'); teacher = await person('instructor', 'Teacher'); ann = await person('learner', 'Ann'); ben = await person('learner', 'Ben'); foreignAdmin = await person('admin', 'Foreign', foreignOrg);
    const sales = (await prisma.department.create({ data: { organizationId: org, name: 'Sales' } })).id;
    for (const user of [ann, ben]) await prisma.departmentMembership.create({ data: { organizationId: org, departmentId: sales, userId: user.id, isPrimary: true } });
    const safety = (await prisma.course.create({ data: { organizationId: org, title: 'Safety', slug: `a-${randomUUID()}`, status: 'published' } })).id;
    const service2 = (await prisma.course.create({ data: { organizationId: org, title: 'Service', slug: `b-${randomUUID()}`, status: 'published' } })).id;
    await prisma.courseInstructor.create({ data: { organizationId: org, courseId: service2, instructorId: teacher.id } });
    await prisma.assignment.createMany({ data: [
      { organizationId: org, courseId: safety, userId: ann.id, status: 'completed', dueAt: new Date(Date.now() + 86_400_000) },
      { organizationId: org, courseId: safety, userId: ben.id, status: 'assigned', dueAt: new Date(Date.now() - 86_400_000) },
      { organizationId: org, courseId: service2, userId: ann.id, status: 'assigned' },
    ] });
    await prisma.courseMaterial.create({ data: { organizationId: org, title: 'Rules', slug: `rules-${randomUUID()}`, kind: 'file', mimeType: 'application/pdf', sizeBytes: 2_097_152 } });
  });
  afterEach(async () => {
    if (!ready || !org) return;
    const organizations = { in: [org, foreignOrg] };
    await prisma.notification.deleteMany({ where: { organizationId: organizations } });
    await prisma.reportRun.deleteMany({ where: { organizationId: organizations } });
    await prisma.reportSchedule.deleteMany({ where: { organizationId: organizations } });
    await prisma.savedReport.deleteMany({ where: { organizationId: organizations } });
    await prisma.analyticsBoards.deleteMany({ where: { organizationId: organizations } });
    await prisma.auditLog.deleteMany({ where: { organizationId: organizations } });
    await prisma.courseMaterial.deleteMany({ where: { organizationId: organizations } });
    await prisma.assignment.deleteMany({ where: { organizationId: organizations } });
    await prisma.courseInstructor.deleteMany({ where: { organizationId: organizations } });
    await prisma.departmentMembership.deleteMany({ where: { organizationId: organizations } });
    await prisma.department.deleteMany({ where: { organizationId: organizations } });
    await prisma.course.deleteMany({ where: { organizationId: organizations } });
    await prisma.membership.deleteMany({ where: { organizationId: organizations } });
    await prisma.user.deleteMany({ where: { organizationId: organizations } });
    await prisma.organization.deleteMany({ where: { id: organizations } });
  });

  it('counts, splits and filters the chosen data inside the scope of the viewer', async () => {
    const byCourse = await service.build(admin, config({ dim2: 'status' }), 'en');
    expect(byCourse).toMatchObject({ records: 3, total: 3, previous: null });
    expect(byCourse.items.map((item) => [item.key, item.value]).sort()).toEqual([['Safety', 2], ['Service', 1]]);
    expect(byCourse.heat?.cols).toEqual(expect.arrayContaining(['Completed', 'Overdue', 'Assigned']));

    const done = await service.build(admin, config({ measure: 'done', dim: 'dep', filterDim: 'course', filterValue: 'Safety' }), 'ru');
    expect(done).toMatchObject({ records: 2, total: 50, filterValues: ['Safety', 'Service'] });

    // An instructor sees only the courses they teach.
    expect((await service.build(teacher, config({}), 'ru')).items.map((item) => item.key)).toEqual(['Service']);
    expect((await service.build(foreignAdmin, config({}), 'ru')).records).toBe(0);

    const users = await service.build(admin, config({ ds: 'users', measure: 'act', dim: 'role' }), 'ru');
    expect(users).toMatchObject({ records: 4, total: 100 });
    const materials = await service.build(admin, config({ ds: 'mats', measure: 'size', dim: 'kind' }), 'ru');
    expect(materials.items).toEqual([{ key: 'PDF', value: 2, count: 1 }]);
    expect((await service.build(admin, config({ ds: 'results', measure: 'count', dim: 'test', period: '30' }), 'ru'))).toMatchObject({ records: 0, previous: 0 });
    expect(builderConfigSchema.safeParse({ ds: 'mats', measure: 'count', dim: 'course' }).success).toBe(false);
  });

  it('keeps the dashboards and the saved reports of the builder for their owner', async () => {
    expect(await service.getDashboards(admin)).toEqual({ activeId: 'main', boards: [] });
    const boards = dashboardsSchema.parse({ activeId: 'b1', boards: [{ id: 'b1', name: 'For managers', order: ['dyn', 'kpi'], sizes: { dyn: 'l' }, hidden: ['heat'] }] });
    await service.saveDashboards(admin, boards);
    expect(await service.getDashboards(admin)).toEqual(boards);
    expect(await service.getDashboards(teacher)).toEqual({ activeId: 'main', boards: [] });

    const saved = await service.createSaved(admin, { name: 'By course', config: config({}) });
    expect(await service.listSaved(admin)).toHaveLength(1);
    expect(await service.listSaved(teacher)).toHaveLength(0);
    // The library of ready reports never shows or touches the reports of the builder.
    expect(await library.listSaved(admin)).toHaveLength(0);
    await expect(library.deleteSaved(admin, saved.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.deleteSaved(teacher, saved.id)).rejects.toBeInstanceOf(NotFoundException);
    await service.deleteSaved(admin, saved.id);
    expect(await service.listSaved(admin)).toHaveLength(0);
  });

  it('makes a PDF and sends a scheduled report only to an account of the organization', async () => {
    const reportConfig = reportConfigSchema.parse({ period: 'all' });
    const file = await library.exportReport(admin, { kind: 'users', config: reportConfig, format: 'pdf' }, 'ru');
    expect(file.filename.endsWith('.pdf')).toBe(true);
    expect(Buffer.from(file.pdf!, 'base64').subarray(0, 4).toString()).toBe('%PDF');

    const input = { name: 'Monthly', kind: 'users', config: reportConfig, frequency: 'monthly' as const, format: 'pdf' as const, recipientIds: [], enabled: true };
    await expect(library.createSchedule(admin, { ...input, recipientEmail: foreignAdmin.email })).rejects.toBeInstanceOf(BadRequestException);
    await expect(library.createSchedule(admin, { ...input, recipientEmail: 'nobody@example.test' })).rejects.toBeInstanceOf(BadRequestException);
    const schedule = await library.createSchedule(admin, { ...input, recipientEmail: ann.email.toUpperCase() });
    expect(schedule.recipientEmail).toBe(ann.email);
    expect((await library.runScheduleNow(admin, schedule.id, 'ru')).status).toBe('sent');
    expect(await prisma.notification.count({ where: { organizationId: org, type: 'report_ready', userId: ann.id } })).toBe(1);
  });
});
