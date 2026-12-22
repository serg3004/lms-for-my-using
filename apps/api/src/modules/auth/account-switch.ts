import { ConflictException, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';

import { hashPassword } from './passwords.js';

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Stage 27.21: the account owner is one person with one user row in every space (organization) of the account, linked by `accountIdentityId`.
 * Their row in another space has no password of its own (a random secret nobody sees): they enter only by switching, never by signing in there.
 * Every row of the owner has the built-in administrator role, so the owner has all rights in every space.
 */
export async function ensureIdentityUser(db: Db, identityId: string, organizationId: string): Promise<{ id: string }> {
  const existing = await db.user.findFirst({ where: { accountIdentityId: identityId, organizationId, deletedAt: null }, select: { id: true, status: true } });
  if (existing) {
    if (existing.status !== 'active') await db.user.update({ where: { id: existing.id }, data: { status: 'active' } });
    await db.membership.upsert({
      where: { organizationId_userId_role: { organizationId, userId: existing.id, role: 'admin' } },
      create: { organizationId, userId: existing.id, role: 'admin' },
      update: {},
    });
    return { id: existing.id };
  }
  const origin = await db.user.findFirst({
    where: { accountIdentityId: identityId, deletedAt: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { email: true, firstName: true, lastName: true, middleName: true, locale: true, timezone: true },
  });
  if (!origin) throw new NotFoundException('The account owner has no user');
  const clash = await db.user.findFirst({ where: { organizationId, email: origin.email }, select: { id: true } });
  if (clash) throw new ConflictException('A person with the owner email already exists in this space');
  const created = await db.user.create({
    data: { ...origin, organizationId, accountIdentityId: identityId, passwordHash: await hashPassword(randomBytes(32).toString('hex')), status: 'active' },
    select: { id: true },
  });
  await db.membership.create({ data: { organizationId, userId: created.id, role: 'admin' } });
  return created;
}
