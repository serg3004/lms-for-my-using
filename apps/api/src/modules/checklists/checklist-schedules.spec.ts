import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service.js';
import { saveChecklistScheduleSchema, type SaveChecklistScheduleInput } from './checklist-schedule.schemas.js';
import { isScheduleDue, localMoment, nextRunDate, type ScheduleRule } from './checklist-schedule-time.js';
import { ChecklistSchedulesService } from './checklist-schedules.service.js';
import type { ChecklistsService } from './checklists.service.js';

const USER = '11111111-1111-4111-8111-111111111111';
const GONE = '22222222-2222-4222-8222-222222222222';
// Tuesday 2026-12-29 09:30 in Qyzylorda (UTC+5).
const NOW = new Date('2026-12-29T04:30:00Z');
const rule = (patch: Partial<ScheduleRule> = {}): ScheduleRule => ({
  frequency: 'weekly', weekdays: [2], monthDay: null, time: '09:00', timezone: 'Asia/Qyzylorda', lastRunOn: null, ...patch,
});
const input: SaveChecklistScheduleInput = {
  active: true, frequency: 'weekly', weekdays: [1, 2, 3, 4, 5], monthDay: null, time: '09:00', timezone: 'Asia/Qyzylorda', dueHours: 8,
  targets: [{ type: 'user', id: USER }],
};

describe('when a repeating checklist runs (plan 28.11, 7)', () => {
  it('reads the day and the clock in its own time zone', () => {
    expect(localMoment(NOW, 'Asia/Qyzylorda')).toEqual({ date: '2026-12-29', time: '09:30' });
    expect(localMoment(new Date('2026-12-31T20:00:00Z'), 'Asia/Qyzylorda')).toEqual({ date: '2027-01-01', time: '01:00' });
  });

  it('is due on its weekday after its time, once a day', () => {
    expect(isScheduleDue(rule(), NOW)).toBe(true);
    expect(isScheduleDue(rule({ time: '10:00' }), NOW)).toBe(false);
    expect(isScheduleDue(rule({ weekdays: [3] }), NOW)).toBe(false);
    expect(isScheduleDue(rule({ lastRunOn: '2026-12-29' }), NOW)).toBe(false);
  });

  it('takes the last day of a shorter month for «31st»', () => {
    const monthly = rule({ frequency: 'monthly', weekdays: [], monthDay: 31 });
    expect(isScheduleDue(monthly, new Date('2027-02-28T05:00:00Z'))).toBe(true);
    expect(isScheduleDue(monthly, NOW)).toBe(false);
    expect(nextRunDate(monthly, NOW)).toBe('2026-12-31');
  });

  it('names the next day', () => {
    expect(nextRunDate(rule(), NOW)).toBe('2027-01-05');
    expect(nextRunDate(rule({ time: '10:00' }), NOW)).toBe('2026-12-29');
    expect(nextRunDate(rule({ weekdays: [] }), NOW)).toBeNull();
  });

  it('refuses an empty rule and an unknown time zone', () => {
    expect(saveChecklistScheduleSchema.safeParse(input).success).toBe(true);
    expect(saveChecklistScheduleSchema.safeParse({ ...input, weekdays: [] }).success).toBe(false);
    expect(saveChecklistScheduleSchema.safeParse({ ...input, frequency: 'monthly' }).success).toBe(false);
    expect(saveChecklistScheduleSchema.safeParse({ ...input, timezone: 'Mars/Base' }).success).toBe(false);
  });
});

describe('ChecklistSchedulesService', () => {
  const row = (patch: Record<string, unknown> = {}) => ({
    id: 's', organizationId: 'o', checklistId: 'c', createdById: 'boss', targets: [{ type: 'user', id: USER }, { type: 'user', id: GONE }],
    active: true, dueHours: 8, lastRunAt: null, lastCreated: null, lastFailed: false, ...rule(), ...patch,
  });
  const setup = (rows: Array<ReturnType<typeof row>>, role = 'admin') => {
    const updateMany = jest.fn(async () => ({ count: 1 }));
    const upsert = jest.fn(async (args: { create: Record<string, unknown> }) => row(args.create));
    const deleteMany = jest.fn(async () => ({ count: 1 }));
    const createMany = jest.fn(async () => ({ count: 1 }));
    const bulk = jest.fn(async () => ({ created: 1 }));
    const prisma = {
      checklistSchedule: { findMany: jest.fn(async () => rows), findFirst: jest.fn(async () => rows[0] ?? null), updateMany, upsert, deleteMany },
      user: { findFirst: jest.fn(async () => ({ id: 'boss' })), findMany: jest.fn(async () => [{ id: USER }]) },
      membership: { findMany: jest.fn(async () => [{ role }]) },
      managerGroup: { findMany: jest.fn(async () => []) },
      group: { findMany: jest.fn(async () => []) },
      groupMember: { findMany: jest.fn(async () => []) },
      checklistInstance: { findMany: jest.fn(async () => [{ userId: USER, checklist: { title: 'Opening' } }]) },
      notification: { createMany },
    } as unknown as PrismaService;
    const service = new ChecklistSchedulesService(prisma, { bulkAssignChecklist: bulk } as unknown as ChecklistsService);
    return { service, updateMany, upsert, deleteMany, createMany, bulk };
  };

  it('assigns to those still here, with the term, and tells them', async () => {
    const { service, bulk, createMany, updateMany } = setup([row()]);
    await expect(service.runDue(NOW)).resolves.toBe(1);
    expect(bulk).toHaveBeenCalledWith('c', 'o', { targets: [{ type: 'user', id: USER }], dueAt: '2026-12-29T12:30:00.000Z' }, 'boss', ['admin']);
    expect(createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ userId: USER, type: 'checklist_scheduled', data: { checklistTitle: 'Opening' } })] });
    expect(updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: { lastCreated: 1, lastFailed: false } }));
  });

  it('skips what is not due and a day already claimed by another server', async () => {
    await expect(setup([row({ time: '23:00' })]).service.runDue(NOW)).resolves.toBe(0);
    const taken = setup([row()]);
    taken.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(taken.service.runDue(NOW)).resolves.toBe(0);
    expect(taken.bulk).not.toHaveBeenCalled();
  });

  it('marks a failed run instead of throwing: the author lost the right', async () => {
    const { service, bulk, updateMany } = setup([row()], 'learner');
    await expect(service.runDue(NOW)).resolves.toBe(0);
    expect(bulk).not.toHaveBeenCalled();
    expect(updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: { lastCreated: 0, lastFailed: true } }));
  });

  it('saves for tomorrow when today’s time has passed, and shows the next day', async () => {
    const { service, upsert } = setup([]);
    const saved = await service.save('o', 'c', input, { id: 'boss', roles: ['admin'] }, NOW);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ lastRunOn: '2026-12-29', createdById: 'boss' }) }));
    expect(saved.schedule.nextRunOn).toBe('2026-12-30');
    await service.save('o', 'c', { ...input, time: '18:00' }, { id: 'boss', roles: ['admin'] }, NOW);
    expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({ update: expect.objectContaining({ lastRunOn: null }) }));
  });

  it('refuses at saving what the author may not assign', async () => {
    const { service, upsert } = setup([]);
    await expect(service.save('o', 'c', { ...input, targets: [{ type: 'group', id: USER }] }, { id: 'm', roles: ['manager'] }, NOW)).rejects.toThrow(ForbiddenException);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('reads and removes the repeat of a sheet', async () => {
    await expect(setup([]).service.get('o', 'c')).resolves.toEqual({ schedule: null });
    const { service, deleteMany } = setup([row({ active: false })]);
    await expect(service.get('o', 'c', NOW)).resolves.toMatchObject({ schedule: { active: false, nextRunOn: null } });
    await service.remove('o', 'c');
    expect(deleteMany).toHaveBeenCalledWith({ where: { organizationId: 'o', checklistId: 'c' } });
  });
});
