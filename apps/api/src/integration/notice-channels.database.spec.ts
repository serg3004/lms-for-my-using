/// <reference types="jest" />

import { jest } from '@jest/globals';
import { randomUUID } from 'node:crypto';

import { PrismaService } from '../database/prisma.service.js';
import { notifyAdmins } from '../common/notify-admins.js';
import { AdminNoticesScheduler } from '../modules/assignments/admin-notices.scheduler.js';
import { AssignmentDueSoonScheduler } from '../modules/assignments/assignment-due-soon.scheduler.js';
import { announceAssignment } from '../modules/assignments/assignment-notice.js';
import { DEFAULT_MATRIX } from '../modules/notifications/escalation.schemas.js';
import { NoticeDispatchScheduler } from '../modules/notifications/notice-dispatch.scheduler.js';
import { NotificationsService } from '../modules/notifications/notifications.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

const DAY = 86_400_000;
const ENV = ['BREVO_API_KEY', 'MAIL_FROM', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_BOT_USERNAME'] as const;

describe('«Каналы» switches apply to every notice; reminder of a near deadline (PostgreSQL, stage 28.7)', () => {
  let prisma: PrismaService;
  let org: string;
  let quiet: string;
  let loud: string;
  let courseId: string;
  const saved = new Map<string, string | undefined>();
  const realFetch = global.fetch;
  let outbound: string[] = [];

  const user = async (last: string) =>
    (await prisma.user.create({ data: { organizationId: org, email: `${last.toLowerCase()}-${randomUUID()}@example.com`, firstName: 'Тест', lastName: last, passwordHash: 'unused', status: 'active' } })).id;
  const notices = (userId: string) => prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    for (const name of ENV) saved.set(name, process.env[name]);
    process.env['BREVO_API_KEY'] = 'test-key';
    process.env['MAIL_FROM'] = 'lms@example.com';
    process.env['TELEGRAM_BOT_TOKEN'] = 'test-token';
    process.env['TELEGRAM_BOT_USERNAME'] = 'test_bot';
    global.fetch = jest.fn(async (url: unknown, init?: { body?: unknown }) => {
      outbound.push(`${String(url).includes('telegram') ? 'tg' : 'mail'} ${String(init?.body ?? '')}`);
      return new Response('{}', { status: 201 });
    }) as never;
    prisma = new PrismaService();
    await prisma.$connect();
    org = (await prisma.organization.create({ data: { name: 'Notices', slug: randomUUID() } })).id;
    quiet = await user('Quiet');
    loud = await user('Loud');
    const off = [0, 0, 0] as [number, number, number];
    await prisma.notificationPreference.create({ data: { userId: quiet, organizationId: org, matrix: { ...DEFAULT_MATRIX, mail: off, tg: off, app: [0, 1, 1] } } });
    await prisma.notificationPreference.create({ data: { userId: loud, organizationId: org, matrix: { ...DEFAULT_MATRIX, mail: [1, 1, 1], tg: [1, 1, 1] } } });
    await prisma.userTelegramLink.create({ data: { userId: loud, organizationId: org, chatId: `chat-${randomUUID()}` } });
    await prisma.userTelegramLink.create({ data: { userId: quiet, organizationId: org, chatId: `chat-${randomUUID()}` } });
    courseId = (await prisma.course.create({ data: { organizationId: org, title: 'Пожарная безопасность', slug: randomUUID(), status: 'published' } })).id;
  });

  afterAll(async () => {
    global.fetch = realFetch;
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    if (!prisma) return;
    try {
      const where = { organizationId: org };
      await prisma.notification.deleteMany({ where });
      await prisma.notificationPreference.deleteMany({ where });
      await prisma.userTelegramLink.deleteMany({ where });
      await prisma.assignment.deleteMany({ where });
      await prisma.progress.deleteMany({ where });
      await prisma.departmentMembership.deleteMany({ where });
      await prisma.department.deleteMany({ where });
      await prisma.membership.deleteMany({ where });
      await prisma.course.deleteMany({ where });
      await prisma.user.deleteMany({ where });
      await prisma.organization.delete({ where: { id: org } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it('keeps the assignment e-mail, the Telegram message and the in-app line from whoever switched them off', async () => {
    outbound = [];
    for (const userId of [quiet, loud]) {
      const assignment = await prisma.assignment.create({ data: { organizationId: org, courseId, userId }, select: { id: true, organizationId: true, userId: true, groupId: true, departmentId: true, course: { select: { title: true } } } });
      await announceAssignment(prisma, assignment);
    }
    expect(outbound.filter((line) => line.startsWith('mail'))).toHaveLength(1);
    expect(outbound.join(' ')).toContain('loud-');
    await new NoticeDispatchScheduler(prisma).run();
    // The e-mail of a new assignment is sent once, at creation; the worker adds only Telegram.
    expect(outbound.filter((line) => line.startsWith('mail'))).toHaveLength(1);
    expect(outbound.filter((line) => line.startsWith('tg'))).toHaveLength(1);
    const service = new NotificationsService(prisma);
    expect(await service.listNotifications(quiet, org)).toHaveLength(0);
    expect(await service.countUnread(quiet, org)).toBe(0);
    expect(await service.countUnread(loud, org)).toBe(1);
  });

  it('sends a result by e-mail and Telegram once, and only to those who want it', async () => {
    outbound = [];
    for (const userId of [quiet, loud]) {
      await prisma.notification.create({ data: { organizationId: org, userId, type: 'work_accepted', data: { courseTitle: 'Касса' }, link: '/learn' } });
    }
    const worker = new NoticeDispatchScheduler(prisma);
    await worker.run();
    await worker.run();
    expect(outbound.map((line) => line.split(' ')[0]).sort()).toEqual(['mail', 'tg']);
    expect(outbound.join(' ')).toContain('Касса');
    expect((await notices(quiet)).every((notice) => notice.dispatchedAt !== null)).toBe(true);
  });

  it('reminds of a deadline once, three days before, and again after the date is moved', async () => {
    const worker = await user('Due');
    const done = await user('Done');
    const soon = await prisma.assignment.create({ data: { organizationId: org, courseId, userId: worker, dueAt: new Date(Date.now() + 2 * DAY) } });
    await prisma.assignment.create({ data: { organizationId: org, courseId, userId: done, dueAt: new Date(Date.now() + 2 * DAY) } });
    await prisma.progress.create({ data: { organizationId: org, courseId, userId: done, status: 'completed', completedAt: new Date() } });
    await prisma.assignment.create({ data: { organizationId: org, courseId, userId: await user('Later'), dueAt: new Date(Date.now() + 10 * DAY) } });
    const scheduler = new AssignmentDueSoonScheduler(prisma);
    expect(await scheduler.run()).toBe(1);
    expect(await scheduler.run()).toBe(0);
    expect((await notices(worker)).map((notice) => notice.type)).toEqual(['assignment_due_soon']);
    expect((await notices(done))).toHaveLength(0);
    await prisma.assignment.update({ where: { id: soon.id }, data: { dueSoonNotifiedAt: null } });
    expect(await scheduler.run()).toBe(1);
    await prisma.progress.deleteMany({ where: { organizationId: org } });
  });

  it('tells every administrator once about a finished course and about a department with overdue assignments', async () => {
    const admin = await user('Admin');
    await prisma.membership.create({ data: { organizationId: org, userId: admin, role: 'admin' } });
    const departmentId = (await prisma.department.create({ data: { organizationId: org, name: 'Розничная сеть' } })).id;
    const late = await user('Late');
    const graduate = await user('Graduate');
    await prisma.departmentMembership.create({ data: { organizationId: org, departmentId, userId: late } });
    await prisma.assignment.create({ data: { organizationId: org, courseId, userId: late, dueAt: new Date(Date.now() - 60_000) } });
    await prisma.progress.create({ data: { organizationId: org, courseId, userId: graduate, status: 'completed', completedAt: new Date() } });
    const scheduler = new AdminNoticesScheduler(prisma);
    await scheduler.run();
    await scheduler.run();
    const written = await notices(admin);
    expect(written.map((notice) => notice.type).sort()).toEqual(['assignments_overdue', 'course_completed']);
    expect(written.find((notice) => notice.type === 'assignments_overdue')?.data).toMatchObject({ department: 'Розничная сеть' });
    expect(written.find((notice) => notice.type === 'course_completed')?.data).toMatchObject({ courseTitle: 'Пожарная безопасность' });
    // A notice with a key is written once however often it is reported.
    const joined = { type: 'invitation_accepted', once: `invitation_accepted:${late}`, link: '/admin/users', data: { name: 'Late Тест' } };
    expect(await notifyAdmins(prisma, org, joined)).toBe(1);
    expect(await notifyAdmins(prisma, org, joined)).toBe(0);
  });
});
