/// <reference types="jest" />

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { PrismaService } from '../database/prisma.service.js';
import { CourseAccessPolicy } from '../modules/course-access/course-access.policy.js';
import { LongreadOverviewService, overviewQuerySchema } from '../modules/longreads/longread-overview.service.js';
import type { LongreadsService } from '../modules/longreads/longreads.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

describe('analytics of the longread library and its dashboards (PostgreSQL, stage 27.16)', () => {
  let prisma: PrismaService;
  let service: LongreadOverviewService;
  let organizationId: string;
  let admin: { id: string; organizationId: string; roles: ('admin' | 'instructor' | 'manager' | 'learner')[] };
  let author: typeof admin;
  let first: string;
  let second: string;
  let reader1: string;
  let reader2: string;
  const query = (input: Record<string, unknown> = {}) => overviewQuerySchema.parse(input);

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService();
    await prisma.$connect();
    service = new LongreadOverviewService(prisma, new CourseAccessPolicy(prisma), { ensureEnabled: async () => undefined } as unknown as LongreadsService);
    organizationId = (await prisma.organization.create({ data: { name: 'Longread overview', slug: randomUUID(), longreadEnabled: true } })).id;
    const user = async (last: string) => (await prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.test`, firstName: 'Test', lastName: last, passwordHash: 'unused' } })).id;
    admin = { id: await user('Admin'), organizationId, roles: ['admin'] };
    author = { id: await user('Author'), organizationId, roles: ['instructor'] };
    reader1 = await user('Reader1');
    reader2 = await user('Reader2');
    const make = async (title: string, createdBy: string) => (await prisma.longread.create({ data: { organizationId, title, slug: randomUUID(), createdBy } })).id;
    first = await make('Safety', author.id);
    second = await make('Onboarding', admin.id);
    const now = new Date();
    const old = new Date(now.getTime() - 200 * 86_400_000);
    await prisma.longreadReading.createMany({ data: [
      { organizationId, longreadId: first, userId: reader1, status: 'completed', completedAt: now, createdAt: new Date(now.getTime() - 600_000), updatedAt: now },
      { organizationId, longreadId: first, userId: reader2, status: 'in_progress', score: 40, updatedAt: now },
      { organizationId, longreadId: second, userId: reader1, status: 'in_progress', score: 10, updatedAt: now },
      { organizationId, longreadId: second, userId: reader2, status: 'completed', completedAt: old, createdAt: old, updatedAt: old },
    ] });
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      const where = { organizationId };
      await prisma.longreadAnalyticsDashboard.deleteMany({ where });
      await prisma.longreadReading.deleteMany({ where });
      await prisma.longread.deleteMany({ where });
      await prisma.user.deleteMany({ where });
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it('counts the readings of the period over all longreads and over one', async () => {
    const all = await service.overview(admin, query());
    expect(all.longreads.map((item) => item.title)).toEqual(['Onboarding', 'Safety']);
    expect(all.kpi).toMatchObject({ views: 3, readers: 2, finishedPercent: 33, medianMinutes: 10 });
    expect(all.perDay.reduce((sum, day) => sum + day.views, 0)).toBe(3);
    expect(all.top.map((item) => item.title)).toEqual(['Safety', 'Onboarding']);
    const one = await service.overview(admin, query({ longreadId: first }));
    expect(one.kpi).toMatchObject({ views: 2, finishedPercent: 50 });
    expect(one.top.map((item) => item.title)).toEqual(['Safety']);
  });

  it('narrows by the employee and by a custom period', async () => {
    expect((await service.overview(admin, query({ userId: reader2 }))).kpi.views).toBe(1);
    expect((await service.overview(admin, query({ period: 'quarter' }))).kpi.views).toBe(3);
    const day = new Date(Date.now() - 200 * 86_400_000).toISOString().slice(0, 10);
    expect((await service.overview(admin, query({ period: 'custom', from: day, to: day }))).kpi.views).toBe(1);
    await expect(service.overview(admin, query({ period: 'custom', from: '2026-12-10', to: '2026-01-01' }))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('shows an instructor only the longreads they created or teach', async () => {
    const mine = await service.overview(author, query());
    expect(mine.longreads.map((item) => item.title)).toEqual(['Safety']);
    expect(mine.kpi.views).toBe(2);
    await expect(service.overview(author, query({ longreadId: second }))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps dashboards of a person: the main one appears, a new one is added, changed, renamed and deleted', async () => {
    const list = await service.listDashboards(admin);
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ name: '' });
    expect(list.items[0]!.cards.map((card) => card.id)).toEqual(['kpi', 'stops', 'perDay', 'top', 'departments']);
    const created = await service.createDashboard(admin, { name: 'Weekly' });
    const cards = [{ id: 'top' as const, size: 's' as const, hidden: false }, { id: 'kpi' as const, size: 'l' as const, hidden: true }];
    const updated = await service.updateDashboard(admin, created.id, { name: 'Weekly review', cards });
    expect(updated).toMatchObject({ name: 'Weekly review', cards });
    expect((await service.listDashboards(admin)).items.map((item) => item.name)).toEqual(['', 'Weekly review']);
    expect((await service.listDashboards(author)).items).toHaveLength(1);
    await expect(service.updateDashboard(author, created.id, { name: 'Taken' })).rejects.toBeInstanceOf(NotFoundException);
    await service.deleteDashboard(admin, created.id);
    await expect(service.deleteDashboard(admin, (await service.listDashboards(admin)).items[0]!.id)).rejects.toBeInstanceOf(BadRequestException);
  });
});
