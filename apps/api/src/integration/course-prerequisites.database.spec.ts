/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import type { PrismaService } from '../database/prisma.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

/**
 * Stage 27.6 on a real database: a course closed by its prerequisites, the strict order of lessons, certificate
 * validity, the check that marks lapsed certificates and opens repeat-pass assignments, and the renewal itself.
 */
describe('course prerequisites and certificate validity (database)', () => {
  const client = new PrismaClient();
  const prisma = client as unknown as PrismaService;
  let organizationId: string;
  let userId: string;
  let adminId: string;
  const runId = randomUUID();

  async function course(title: string, extra: Record<string, unknown> = {}) {
    const created = await client.course.create({ data: { organizationId, title, slug: `${title.toLowerCase().replace(/\W+/g, '-')}-${runId.slice(0, 8)}`, status: 'published', ...extra } });
    const lesson = await client.lesson.create({ data: { organizationId, courseId: created.id, title: `${title} L1`, slug: `l1-${randomUUID().slice(0, 8)}`, status: 'published', order: 0 } });
    const second = await client.lesson.create({ data: { organizationId, courseId: created.id, title: `${title} L2`, slug: `l2-${randomUUID().slice(0, 8)}`, status: 'published', order: 1 } });
    return { id: created.id, lessons: [lesson.id, second.id] };
  }

  async function complete(courseId: string, lessonId: string) {
    await client.progress.upsert({
      where: { courseId_lessonId_userId: { courseId, lessonId, userId } },
      create: { organizationId, courseId, lessonId, userId, status: 'completed', completedAt: new Date() },
      update: { status: 'completed', completedAt: new Date() },
    });
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    organizationId = (await client.organization.create({ data: { name: `Prereq ${runId}`, slug: `prereq-${runId}` } })).id;
    userId = (await client.user.create({ data: { organizationId, email: `learner-${runId}@example.test`, passwordHash: 'x', firstName: 'Ученик', lastName: 'Тест' } })).id;
    adminId = (await client.user.create({ data: { organizationId, email: `admin-${runId}@example.test`, passwordHash: 'x', firstName: 'Админ', lastName: 'Тест' } })).id;
    await client.membership.create({ data: { organizationId, userId: adminId, role: 'admin' } });
  });

  afterAll(async () => {
    const where = { organizationId };
    await client.certificate.deleteMany({ where });
    await client.assignment.deleteMany({ where });
    await client.progress.deleteMany({ where });
    await client.coursePrerequisite.deleteMany({ where });
    await client.lesson.deleteMany({ where });
    await client.course.deleteMany({ where });
    await client.auditLog.deleteMany({ where }).catch(() => undefined);
    await client.membership.deleteMany({ where });
    await client.user.deleteMany({ where });
    await client.organization.deleteMany({ where: { id: organizationId } });
    await client.$disconnect();
  });

  it('keeps a course closed until its prerequisite is passed, and refuses a loop', async () => {
    const { CoursePrerequisitesService } = await import('../modules/course-prerequisites/public.js');
    const service = new CoursePrerequisitesService(prisma);
    const basics = await course('Basics');
    const advanced = await course('Advanced');
    await service.replace(advanced.id, organizationId, [basics.id], adminId);
    expect((await service.list(advanced.id, organizationId)).map((row) => row.id)).toEqual([basics.id]);
    expect(await service.lockState(advanced.id, userId, organizationId)).toMatchObject({ open: false, missing: [{ id: basics.id }] });
    await expect(service.assertOpen(advanced.id, userId, organizationId)).rejects.toMatchObject({ response: { code: 'course_locked' } });

    await complete(basics.id, basics.lessons[0]!);
    expect((await service.lockState(advanced.id, userId, organizationId)).open).toBe(false);
    await complete(basics.id, basics.lessons[1]!);
    expect(await service.lockState(advanced.id, userId, organizationId)).toMatchObject({ open: true, missing: [] });

    await expect(service.replace(basics.id, organizationId, [advanced.id], adminId)).rejects.toThrow('loop');
    await expect(service.replace(basics.id, organizationId, [basics.id], adminId)).rejects.toThrow('itself');
  });

  it('opens a lesson only after the earlier ones when the order is strict', async () => {
    const { CoursePrerequisitesService } = await import('../modules/course-prerequisites/public.js');
    const service = new CoursePrerequisitesService(prisma);
    const strict = await course('Strict', { strictOrder: true });
    await expect(service.assertLessonInOrder(strict.id, strict.lessons[1]!, userId, organizationId)).rejects.toMatchObject({ response: { code: 'lesson_locked' } });
    await service.assertLessonInOrder(strict.id, strict.lessons[0]!, userId, organizationId);
    await complete(strict.id, strict.lessons[0]!);
    await service.assertLessonInOrder(strict.id, strict.lessons[1]!, userId, organizationId);
  });

  it('sets the end of a certificate from the course, marks it expired, opens a repeat pass and renews it', async () => {
    const { CertificatesService } = await import('../modules/certificates/certificates.service.js');
    const service = new CertificatesService(prisma);
    const valid = await course('Valid', { certValidMonths: 12 });
    await complete(valid.id, valid.lessons[0]!);
    await complete(valid.id, valid.lessons[1]!);
    const input = { organizationId, courseId: valid.id, userId };
    const issued = await service.issueCertificate(input, { id: adminId, organizationId, roles: ['admin'] });
    expect(issued.validUntil).toBeTruthy();
    expect(Math.round((issued.validUntil!.getTime() - issued.issuedAt.getTime()) / 86_400_000 / 30)).toBe(12);
    expect((await service.issueCertificate(input, { id: adminId, organizationId, roles: ['admin'] })).id).toBe(issued.id);

    // a year and a day later the certificate has lapsed
    const later = new Date(issued.validUntil!.getTime() + 86_400_000);
    const first = await service.sweepExpiry(organizationId, later);
    expect(first).toEqual({ expired: 1, assignments: 1, notified: 0 });
    expect(await service.sweepExpiry(organizationId, later)).toEqual({ expired: 0, assignments: 0, notified: 0 });
    expect(await client.assignment.count({ where: { organizationId, courseId: valid.id, userId, source: 'recert' } })).toBe(1);
    expect((await client.certificate.findUniqueOrThrow({ where: { id: issued.id } })).status).toBe('expired');
    expect(await client.progress.count({ where: { organizationId, courseId: valid.id, userId, status: 'completed' } })).toBe(0);

    // not renewed before the course is passed again
    await expect(service.issueCertificate(input, { id: adminId, organizationId, roles: ['admin'] })).rejects.toThrow('not available');
    await complete(valid.id, valid.lessons[0]!);
    await complete(valid.id, valid.lessons[1]!);
    const renewed = await service.issueCertificate(input, { id: adminId, organizationId, roles: ['admin'] });
    expect(renewed.id).toBe(issued.id);
    expect(renewed.status).toBe('issued');
    expect(renewed.validUntil!.getTime()).toBeGreaterThan(issued.validUntil!.getTime());
  });

  it('opens a repeat pass in advance for a certificate that ends within 30 days, without touching progress', async () => {
    const { CertificatesService } = await import('../modules/certificates/certificates.service.js');
    const service = new CertificatesService(prisma);
    const soon = await course('Soon', { certValidMonths: 6 });
    await complete(soon.id, soon.lessons[0]!);
    await complete(soon.id, soon.lessons[1]!);
    const issued = await service.issueCertificate({ organizationId, courseId: soon.id, userId }, { id: adminId, organizationId, roles: ['admin'] });
    const nearEnd = new Date(issued.validUntil!.getTime() - 10 * 86_400_000);
    expect(await service.sweepExpiry(organizationId, nearEnd)).toEqual({ expired: 0, assignments: 1, notified: 1 });
    expect(await client.notification.count({ where: { organizationId, userId, type: 'certificate_expiring' } })).toBe(1);
    expect(await service.sweepExpiry(organizationId, nearEnd)).toEqual({ expired: 0, assignments: 0, notified: 0 });
    expect(await client.notification.count({ where: { organizationId, userId, type: 'certificate_expiring' } })).toBe(1);
    expect((await client.certificate.findUniqueOrThrow({ where: { id: issued.id } })).status).toBe('issued');
    expect(await client.progress.count({ where: { organizationId, courseId: soon.id, userId, status: 'completed' } })).toBe(2);
  });
});
