import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../../database/prisma.service.js';

import { afterCheck } from './checklist-remediation.js';
import type { ChecklistsService } from './checklists.service.js';
import { RemediationRecheckService } from './remediation-recheck.service.js';

/** A write whose arguments the test reads afterwards. */
const saved = <T>(value: T) => jest.fn<(args: unknown) => Promise<T>>().mockResolvedValue(value);

const ORG = 'org';
const now = new Date('2026-03-01T00:00:00Z');

function sheetClient(sheet: Record<string, unknown>, guestName: string | null = null) {
  const tx = {
    checklistInstance: { findFirst: jest.fn(async () => ({ userId: 'user', guestName, checklistId: 'sheet', templateSnapshot: { checklist: sheet }, checklist: { createdBy: 'author' } })) },
    checklistItemResult: { findMany: jest.fn(async () => [{ itemId: 'a', checked: false, answerState: 'answered' }, { itemId: 'b', checked: false, answerState: 'answered' }]) },
    longread: { findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((id) => ({ id, title: id }))) },
    remediation: { createMany: saved({ count: 1 }) },
    longreadAssignment: { upsert: saved({}) },
    longreadReading: { findFirst: jest.fn(async () => null) },
    notification: { create: saved({}) },
  };
  return tx;
}

const items = [{ id: 'a', text: 'First', remedialLongreadId: 'own' }, { id: 'b', text: 'Second' }];

describe('lessons of a finished check (plan 28.11, 1)', () => {
  it('gives a criterion its own lesson and the others the lesson of the sheet', async () => {
    const tx = sheetClient({ items, remedialLongreadId: 'common', remedialRecheck: false });
    await afterCheck(tx as never, ORG, 'instance', 'actor', now);
    expect(tx.remediation.createMany.mock.calls.map(([args]) => (args as { data: Array<{ longreadId: string; recheck: boolean }> }).data[0])).toEqual([
      expect.objectContaining({ longreadId: 'own', recheck: false, sourceId: 'instance', checklistId: 'sheet' }),
      expect.objectContaining({ longreadId: 'common' }),
    ]);
  });

  it('gives a guest nothing', async () => {
    const tx = sheetClient({ items, remedialLongreadId: 'common' }, 'Guest');
    await afterCheck(tx as never, ORG, 'instance', 'actor', now);
    expect(tx.remediation.createMany).not.toHaveBeenCalled();
  });
});

type Row = { organizationId: string; userId: string; sourceId: string; assessmentId: string | null; checklistId: string | null; recheck: boolean; readAt: Date | null; id: string };
const row = (patch: Partial<Row> = {}): Row => ({ id: 'r', organizationId: ORG, userId: 'user', sourceId: 'source', assessmentId: null, checklistId: null, recheck: true, readAt: null, ...patch });

function recheckClient(rows: Row[], options: { passed?: number; used?: number; session?: boolean; claimed?: number } = {}) {
  const prisma = {
    remediation: {
      findMany: jest.fn(async ({ where }: { where: { longreadId?: string } }) => (where.longreadId ? rows : rows.map((item) => ({ ...item, readAt: item.readAt ?? now })))),
      updateMany: saved({ count: options.claimed ?? 1 }),
    },
    assessment: { findFirst: jest.fn(async () => ({ title: 'Test', maxAttempts: 1, createdBy: 'author' })) },
    assessmentAttempt: {
      findFirst: jest.fn(async () => ({ placementId: null, startedAt: now })),
      count: jest.fn(async ({ where }: { where: { passed?: boolean } }) => (where.passed ? options.passed ?? 0 : options.used ?? 1)),
    },
    assessmentAttemptGrant: { count: jest.fn(async () => 0), create: saved({}) },
    checklistInstance: { findFirst: jest.fn(async () => ({ assignedBy: 'boss', checklist: { title: 'Sheet', createdBy: 'author', remedialDueDays: 2 } })) },
    checklistSession: { findFirst: jest.fn(async () => (options.session ? { observerId: 'observer' } : null)) },
    notification: { create: saved({}) },
  };
  const checklists = { assignChecklist: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue({}) };
  const service = new RemediationRecheckService(prisma as unknown as PrismaService, checklists as unknown as ChecklistsService);
  return { prisma, checklists, service };
}

describe('the repeat after the lesson (plan 28.11, 1)', () => {
  it('gives one more attempt when the limit is used up, and says so', async () => {
    const { prisma, service } = recheckClient([row({ assessmentId: 'test' })]);
    await service.onRead(ORG, 'user', 'lesson', now);
    expect(prisma.assessmentAttemptGrant.create).toHaveBeenCalledWith({ data: { organizationId: ORG, assessmentId: 'test', userId: 'user', grantedBy: 'author' } });
    expect(prisma.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ type: 'remedial_recheck', link: '/learn/assessments/test' }) });
  });

  it('does not touch a test that has been passed since', async () => {
    const { prisma, service } = recheckClient([row({ assessmentId: 'test' })], { passed: 1 });
    await service.onRead(ORG, 'user', 'lesson', now);
    expect(prisma.assessmentAttemptGrant.create).not.toHaveBeenCalled();
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('assigns the check again with the sheet\'s term', async () => {
    const { checklists, prisma, service } = recheckClient([row({ checklistId: 'sheet' })]);
    await service.onRead(ORG, 'user', 'lesson', now);
    expect(checklists.assignChecklist).toHaveBeenCalledWith('sheet', ORG, { userId: 'user', dueAt: '2026-03-03T00:00:00.000Z' }, 'boss');
    expect(prisma.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ link: '/learn/checklists' }) });
  });

  it('stays quiet when the check is already assigned again', async () => {
    const { checklists, prisma, service } = recheckClient([row({ checklistId: 'sheet' })]);
    checklists.assignChecklist.mockRejectedValueOnce(new BadRequestException('active'));
    await service.onRead(ORG, 'user', 'lesson', now);
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('never fails the reading: an unexpected error leaves the lesson open for the next visit', async () => {
    const { checklists, prisma, service } = recheckClient([row({ checklistId: 'sheet' })]);
    checklists.assignChecklist.mockRejectedValueOnce(new Error('database is away'));
    await expect(service.onRead(ORG, 'user', 'lesson', now)).resolves.toBeUndefined();
    expect(prisma.remediation.updateMany).toHaveBeenLastCalledWith({ where: { organizationId: ORG, sourceId: 'source', longreadId: 'lesson' }, data: { readAt: null, recheckedAt: null } });
  });

  it('asks the observer to repeat a check they led', async () => {
    const { checklists, prisma, service } = recheckClient([row({ checklistId: 'sheet' })], { session: true });
    await service.onRead(ORG, 'user', 'lesson', now);
    expect(checklists.assignChecklist).not.toHaveBeenCalled();
    expect(prisma.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 'observer', type: 'remedial_recheck_observer' }) });
  });

  it('repeats nothing when not asked to, when already repeated, or when nothing was open', async () => {
    for (const { prisma, service } of [recheckClient([row({ recheck: false, assessmentId: 'test' })]), recheckClient([row({ assessmentId: 'test' })], { claimed: 0 }), recheckClient([])]) {
      await service.onRead(ORG, 'user', 'lesson', now);
      expect(prisma.notification.create).not.toHaveBeenCalled();
    }
  });
});
