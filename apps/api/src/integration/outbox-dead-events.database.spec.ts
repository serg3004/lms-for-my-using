/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { PrismaService } from '../database/prisma.service.js';
import type { BackgroundJobsService } from '../modules/background-jobs/public.js';
import { OutboxService } from '../modules/outbox/outbox.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

describe('set-aside outbox events — database (stage 28.20)', () => {
  let prisma: PrismaService;
  let outbox: OutboxService;
  const own = randomUUID();
  const other = randomUUID();
  const ids: string[] = [];

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, {
      allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true',
    });
    prisma = new PrismaService();
    await prisma.$connect();
    outbox = new OutboxService(prisma, {} as BackgroundJobsService);
  });

  afterAll(async () => {
    await prisma.outboxEvent.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  async function setAside(organizationId: string) {
    const event = await prisma.outboxEvent.create({
      data: { topic: 'notification.email', payload: { organizationId }, attempts: 10, deadAt: new Date() },
    });
    ids.push(event.id);
    return event.id;
  }

  it('lists, repeats and removes only the events of the asking organization', async () => {
    const mine = await setAside(own);
    const theirs = await setAside(other);

    await expect(outbox.listDead(own)).resolves.toEqual([expect.objectContaining({ id: mine })]);
    await expect(outbox.retryDead(theirs, own)).resolves.toBe(false);
    await expect(outbox.discardDead(theirs, own)).resolves.toBe(false);
    await expect(prisma.outboxEvent.findUniqueOrThrow({ where: { id: theirs } })).resolves.toMatchObject({ attempts: 10 });

    await expect(outbox.retryDead(mine, own)).resolves.toBe(true);
    await expect(prisma.outboxEvent.findUniqueOrThrow({ where: { id: mine } })).resolves.toMatchObject({ attempts: 0, deadAt: null });
    await expect(outbox.discardDead(theirs, other)).resolves.toBe(true);
  });
});
