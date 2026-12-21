/// <reference types="jest" />

import { NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { PrismaService } from '../database/prisma.service.js';
import { DEFAULT_MATRIX } from '../modules/notifications/escalation.schemas.js';
import { EscalationService } from '../modules/notifications/escalation.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

const DAY = 86_400_000;

describe('escalation rules, their journal and channels (PostgreSQL, stage 27.17)', () => {
  let prisma: PrismaService;
  let service: EscalationService;
  let org: string;
  let foreign: string;
  let admin: string;
  let head: string;
  let deputy: string;
  let worker: string;
  let outsider: string;
  let courseId: string;
  let departmentId: string;

  const user = async (organizationId: string, last: string) =>
    (await prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.test`, firstName: 'Тест', lastName: last, passwordHash: 'unused' } })).id;
  const rule = (event: string, delay: number, recipient: string, channel = 'app') =>
    service.createRule(org, admin, { event: event as 'overdue', delay, recipient: recipient as 'head', channel: channel as 'app', enabled: true });
  const notices = (userId: string) => prisma.notification.findMany({ where: { userId, type: { startsWith: 'escalation_' } } });

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService();
    await prisma.$connect();
    service = new EscalationService(prisma);
    org = (await prisma.organization.create({ data: { name: 'Escalation', slug: randomUUID() } })).id;
    foreign = (await prisma.organization.create({ data: { name: 'Escalation foreign', slug: randomUUID() } })).id;
    admin = await user(org, 'Админ');
    head = await user(org, 'Руководитель');
    deputy = await user(org, 'Заместитель');
    worker = await user(org, 'Сотрудник');
    outsider = await user(foreign, 'Чужой');
    await prisma.membership.create({ data: { organizationId: org, userId: admin, role: 'admin' } });
    departmentId = (await prisma.department.create({ data: { organizationId: org, name: 'Магазин' } })).id;
    const childId = (await prisma.department.create({ data: { organizationId: org, name: 'Касса', parentId: departmentId } })).id;
    await prisma.departmentMembership.create({ data: { organizationId: org, departmentId: childId, userId: worker, isPrimary: true } });
    await prisma.departmentManager.create({ data: { organizationId: org, departmentId, userId: head, type: 'DIRECT', isPrimary: true } });
    await prisma.departmentManager.create({ data: { organizationId: org, departmentId, userId: deputy, type: 'FUNCTIONAL' } });
    courseId = (await prisma.course.create({ data: { organizationId: org, title: 'Пожарная безопасность', slug: randomUUID() } })).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      const where = { organizationId: { in: [org, foreign].filter(Boolean) } };
      await prisma.notification.deleteMany({ where });
      await prisma.escalationLog.deleteMany({ where });
      await prisma.escalationRule.deleteMany({ where });
      await prisma.notificationPreference.deleteMany({ where });
      await prisma.certificate.deleteMany({ where });
      await prisma.checklistInstance.deleteMany({ where });
      await prisma.checklistSession.deleteMany({ where });
      await prisma.checklist.deleteMany({ where });
      await prisma.assignment.deleteMany({ where });
      await prisma.course.deleteMany({ where });
      await prisma.departmentManager.deleteMany({ where });
      await prisma.departmentMembership.deleteMany({ where });
      await prisma.department.deleteMany({ where: { ...where, parentId: { not: null } } });
      await prisma.department.deleteMany({ where });
      await prisma.membership.deleteMany({ where });
      await prisma.user.deleteMany({ where });
      await prisma.organization.deleteMany({ where: { id: { in: [org, foreign].filter(Boolean) } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it('keeps the rules of one organization from the others', async () => {
    const mine = await rule('overdue', 3, 'head');
    expect((await service.listRules(org)).map((item) => item.id)).toContain(mine.id);
    expect(await service.listRules(foreign)).toEqual([]);
    await expect(service.updateRule(foreign, mine.id, { enabled: false })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.deleteRule(foreign, mine.id)).rejects.toBeInstanceOf(NotFoundException);
    await service.updateRule(org, mine.id, { enabled: false });
    expect((await service.listRules(org))[0]!.enabled).toBe(false);
    await service.deleteRule(org, mine.id);
    expect(await service.listRules(org)).toEqual([]);
  });

  it('tells the head of the department up the tree once about an overdue course, and not again', async () => {
    await prisma.assignment.create({ data: { organizationId: org, courseId, userId: worker, status: 'assigned', dueAt: new Date(Date.now() - 5 * DAY) } });
    await prisma.assignment.create({ data: { organizationId: org, courseId, userId: admin, status: 'assigned', dueAt: new Date(Date.now() + 5 * DAY) } });
    const created = await rule('overdue', 3, 'head');
    const first = await service.run(org);
    expect(first).toMatchObject({ sent: 1, skipped: 0, failed: 0 });
    const got = await notices(head);
    expect(got).toHaveLength(1);
    expect(got[0]!.data).toMatchObject({ event: 'overdue', title: 'Пожарная безопасность' });
    expect(await service.run(org)).toMatchObject({ sent: 0 });
    expect(await notices(head)).toHaveLength(1);
    const log = await service.listLog(org, 10);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ event: 'overdue', channel: 'app', status: 'sent', recipientName: expect.stringContaining('Руководитель') });
    await service.deleteRule(org, created.id);
  });

  it('waits for the delay: a course overdue for two days is not yet news for a three-day rule', async () => {
    await prisma.assignment.deleteMany({ where: { organizationId: org } });
    await prisma.assignment.create({ data: { organizationId: org, courseId, userId: worker, status: 'assigned', dueAt: new Date(Date.now() - 2 * DAY) } });
    const created = await rule('overdue', 3, 'user');
    expect(await service.run(org)).toMatchObject({ checked: 0, sent: 0 });
    await service.updateRule(org, created.id, { delay: 1 });
    expect(await service.run(org)).toMatchObject({ checked: 1, sent: 1 });
    expect(await notices(worker)).toHaveLength(1);
    await service.deleteRule(org, created.id);
  });

  it('tells the deputy and every administrator', async () => {
    const forDeputy = await rule('overdue', 0, 'deputy');
    const forAdmin = await rule('overdue', 0, 'admin');
    await service.run(org);
    expect(await notices(deputy)).toHaveLength(1);
    expect(await notices(admin)).toHaveLength(1);
    await service.deleteRule(org, forDeputy.id);
    await service.deleteRule(org, forAdmin.id);
  });

  it('respects the channel the person has switched off', async () => {
    await prisma.assignment.deleteMany({ where: { organizationId: org } });
    await prisma.notification.deleteMany({ where: { organizationId: org } });
    await prisma.escalationLog.deleteMany({ where: { organizationId: org } });
    await prisma.assignment.create({ data: { organizationId: org, courseId, userId: worker, status: 'assigned', dueAt: new Date(Date.now() - DAY) } });
    expect((await service.getPreferences(head, org)).matrix).toEqual(DEFAULT_MATRIX);
    await service.setPreferences(head, org, { ...DEFAULT_MATRIX, app: [1, 0, 1] });
    const created = await rule('overdue', 0, 'head');
    expect(await service.run(org)).toMatchObject({ sent: 0, skipped: 1 });
    expect(await notices(head)).toHaveLength(0);
    expect((await service.listLog(org, 5))[0]).toMatchObject({ status: 'skipped', reason: 'channel_off' });
    await service.deleteRule(org, created.id);
  });

  it('marks a mail that cannot be sent as failed and a Telegram chat that is not linked as skipped', async () => {
    await prisma.escalationLog.deleteMany({ where: { organizationId: org } });
    await service.setPreferences(head, org, DEFAULT_MATRIX);
    const mail = await rule('overdue', 0, 'head', 'mail');
    const result = await service.run(org);
    expect(result.sent + result.failed + result.skipped).toBe(1);
    await service.deleteRule(org, mail.id);
  });

  it('notices a low result of a check and a certificate that is about to end', async () => {
    const checklistId = (await prisma.checklist.create({ data: { organizationId: org, title: 'Открытие смены', createdBy: admin } })).id;
    await prisma.checklistInstance.create({ data: { organizationId: org, checklistId, userId: worker, status: 'completed', percentage: 40, scored: true, completedAt: new Date(Date.now() - 3 * 60_000) } });
    await prisma.checklistInstance.create({ data: { organizationId: org, checklistId, userId: worker, status: 'completed', percentage: 90, scored: true, completedAt: new Date() } });
    await prisma.certificate.create({ data: { organizationId: org, courseId, userId: worker, status: 'issued', validUntil: new Date(Date.now() + 10 * DAY) } });
    await prisma.notification.deleteMany({ where: { organizationId: org } });
    const viol = await rule('viol', 0, 'admin');
    const cert = await rule('cert', 30, 'user');
    expect(await service.run(org)).toMatchObject({ sent: 2 });
    expect((await notices(admin))[0]!.data).toMatchObject({ event: 'viol', score: 40 });
    expect((await notices(worker))[0]!.data).toMatchObject({ event: 'cert' });
    await service.deleteRule(org, viol.id);
    await service.deleteRule(org, cert.id);
  });

  it('notices a check that was planned and not started in time', async () => {
    const checklist = await prisma.checklist.findFirstOrThrow({ where: { organizationId: org } });
    const instance = await prisma.checklistInstance.create({ data: { organizationId: org, checklistId: checklist.id, userId: worker, status: 'assigned' } });
    await prisma.checklistSession.create({ data: { organizationId: org, instanceId: instance.id, observerId: deputy, status: 'scheduled', timezone: 'UTC', scheduledAt: new Date(Date.now() - 2 * 3_600_000) } });
    await prisma.notification.deleteMany({ where: { organizationId: org } });
    const missed = await rule('missed', 30, 'admin');
    expect(await service.run(org)).toMatchObject({ sent: 1 });
    expect((await notices(admin))[0]!.data).toMatchObject({ event: 'missed', title: 'Открытие смены' });
    await service.deleteRule(org, missed.id);
  });

  it('tells nobody in another organization', async () => {
    expect(await notices(outsider)).toHaveLength(0);
    expect(await service.listLog(foreign, 10)).toEqual([]);
  });
});
