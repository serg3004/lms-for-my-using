/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { crossTenantReferences } from '../database/tenant-references.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// Plan 28.17: the database refuses a record that joins two organizations, and the audit finds one that already does.
describe('organization guard in the database', () => {
  const prisma = new PrismaClient();
  const organizations: string[] = [];
  let user = '';
  let course = '';

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    const run = randomUUID();
    for (const name of ['one', 'two']) organizations.push((await prisma.organization.create({ data: { name: `Guard ${name} ${run}`, slug: `guard-${name}-${run}` } })).id);
    user = (await prisma.user.create({ data: { organizationId: organizations[0]!, email: `guard-${run}@example.test`, passwordHash: 'x', firstName: 'Guard', lastName: 'User' } })).id;
    course = (await prisma.course.create({ data: { organizationId: organizations[0]!, title: 'Guarded', slug: 'guarded' } })).id;
  });

  afterAll(async () => {
    try {
      for (const id of organizations) {
        await prisma.membership.deleteMany({ where: { organizationId: id } });
        await prisma.assignment.deleteMany({ where: { organizationId: id } });
        await prisma.course.deleteMany({ where: { organizationId: id } });
        await prisma.user.deleteMany({ where: { organizationId: id } });
        await prisma.organization.deleteMany({ where: { id } });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it('refuses a role, and a move of an assignment, that would join two organizations', async () => {
    const [own, other] = organizations as [string, string];
    await expect(prisma.membership.create({ data: { organizationId: other, userId: user, role: 'admin' } })).rejects.toThrow();
    const assignment = await prisma.assignment.create({ data: { organizationId: own, courseId: course, userId: user } });
    await expect(prisma.assignment.update({ where: { id: assignment.id }, data: { organizationId: other } })).rejects.toThrow();
    expect(await prisma.membership.count({ where: { organizationId: other } })).toBe(0);
    expect((await prisma.assignment.findUniqueOrThrow({ where: { id: assignment.id } })).organizationId).toBe(own);
  });

  it('reports a record that already joins two organizations', async () => {
    const [own, other] = organizations as [string, string];
    const seen = new Error('rolled back');
    // The bad record is made with the triggers off and taken back with the whole transaction.
    await expect(prisma.$transaction(async (transaction) => {
      await transaction.$executeRawUnsafe('set local session_replication_role = replica');
      await transaction.membership.create({ data: { organizationId: other, userId: user, role: 'learner' } });
      const report = await crossTenantReferences(transaction as PrismaClient);
      expect(report.checked).toBeGreaterThan(100);
      expect(report.found).toContainEqual({ table: 'memberships', columns: 'user_id', target: 'users', rows: 1 });
      throw seen;
    }, { timeout: 30_000 })).rejects.toBe(seen);
    expect(await prisma.membership.count({ where: { organizationId: other } })).toBe(0);
    expect(own).not.toBe(other);
  });
});
