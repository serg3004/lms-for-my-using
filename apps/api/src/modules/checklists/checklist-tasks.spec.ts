import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';
import type { UploadService } from '../upload/public.js';
import type { ChecklistReviewAccessService } from './checklist-review-access.service.js';
import { createFailedItemTasks, isFailed, type TaskAnswer, type TaskSheet } from './checklist-task-rules.js';
import { assertTaskAssignee, taskSettings } from './checklist-task-settings.js';
import { ChecklistTasksService } from './checklist-tasks.service.js';

const answer = (itemId: string, patch: Partial<TaskAnswer> = {}): TaskAnswer => ({ itemId, checked: false, scaleLevel: null, answerState: 'answered', comment: null, ...patch });
const scale = { levels: [{ value: 1, score: 0 }, { value: 2, score: 5 }] };
const sheet: TaskSheet = {
  scoringMode: 'sum_points', taskOnFail: true, taskDueDays: 2,
  items: [{ id: 'tick', text: '<p>Floor is clean</p>' }, { id: 'temp', text: 'Temperature', answerKind: 'number' }, { id: 'rate', text: 'Greeting', scale }],
};
const failing = [answer('tick', { comment: 'wet' }), answer('temp', { numberValue: 9 }), answer('rate', { scaleLevel: 1 })];

describe('which criteria failed (plan 28.11, 6)', () => {
  const fails = (id: string, value: TaskAnswer | undefined, custom = sheet) => isFailed(custom, custom.items.find((item) => item.id === id)!, value);

  it('counts «no», a number outside its limits and the lowest level', () => {
    expect(failing.map((entry) => fails(entry.itemId, entry))).toEqual([true, true, true]);
  });

  it('does not count a pass, an empty answer or «N/A»', () => {
    expect(fails('tick', answer('tick', { checked: true }))).toBe(false);
    expect(fails('tick', undefined)).toBe(false);
    expect(fails('tick', answer('tick', { answerState: 'skipped' }))).toBe(false);
    expect(fails('temp', answer('temp', { numberValue: null }))).toBe(false);
    expect(fails('temp', answer('temp', { numberValue: 4, checked: true }))).toBe(false);
    expect(fails('rate', answer('rate', { scaleLevel: 2 }))).toBe(false);
  });

  it('reads the levels of the whole sheet, and a scale without a worse level never fails', () => {
    const shared: TaskSheet = { scoringMode: 'scale', scaleLevels: [{ level: 1, points: 1 }, { level: 2, points: 3 }], items: [{ id: 'x', text: 'X' }] };
    expect(fails('x', answer('x', { scaleLevel: 1 }), shared)).toBe(true);
    expect(fails('x', answer('x', { scaleLevel: 2 }), shared)).toBe(false);
    expect(fails('x', answer('x', { scaleLevel: 1 }), { ...shared, scaleLevels: [{ level: 1, points: 1 }] })).toBe(false);
  });
});

describe('tasks of a finished check', () => {
  const client = (templateSnapshot: unknown, people: string[], guestName: string | null = null) => {
    const createMany = jest.fn(async (args: { data: unknown[] }) => ({ count: args.data.length }));
    const notify = jest.fn(async () => ({}));
    const tx = {
      checklistInstance: { findFirst: jest.fn(async () => ({ userId: 'checked', guestName, templateSnapshot, checklist: { createdBy: 'author' } })) },
      checklistItemResult: { findMany: jest.fn(async () => failing) },
      user: { findMany: jest.fn(async () => people.map((id) => ({ id }))) },
      checklistTask: { createMany }, notification: { create: notify },
    } as unknown as PrismaService;
    return { tx, createMany, notify };
  };

  it('gives them to the checked person with the due date and one notice', async () => {
    const { tx, createMany, notify } = client({ checklist: sheet }, ['checked', 'author']);
    await expect(createFailedItemTasks(tx, 'o', 'i', 'observer', new Date('2026-01-01T00:00:00Z'))).resolves.toBe(3);
    const data = createMany.mock.calls[0]![0].data as Array<Record<string, unknown>>;
    expect(data[0]).toMatchObject({ assigneeId: 'checked', title: 'Floor is clean', note: 'wet', createdById: 'observer', dueAt: new Date('2026-01-03T00:00:00Z') });
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('prefers the chosen person, and falls back to the author for a guest', async () => {
    const chosen = client({ checklist: { ...sheet, taskAssigneeId: 'fixer' } }, ['fixer', 'checked']);
    await createFailedItemTasks(chosen.tx, 'o', 'i', 'observer');
    expect((chosen.createMany.mock.calls[0]![0].data as Array<{ assigneeId: string }>)[0]!.assigneeId).toBe('fixer');
    const guest = client({ checklist: sheet }, ['checked', 'author'], 'Visitor');
    await createFailedItemTasks(guest.tx, 'o', 'i', 'checked');
    expect((guest.createMany.mock.calls[0]![0].data as Array<{ assigneeId: string }>)[0]!.assigneeId).toBe('author');
  });

  it('does nothing when the sheet does not ask for tasks or nobody can take them', async () => {
    for (const snapshot of [null, { checklist: { ...sheet, taskOnFail: false } }]) {
      const { tx, createMany } = client(snapshot, ['checked']);
      await expect(createFailedItemTasks(tx, 'o', 'i', 'a')).resolves.toBe(0);
      expect(createMany).not.toHaveBeenCalled();
    }
    await expect(createFailedItemTasks(client({ checklist: sheet }, []).tx, 'o', 'i', 'a')).resolves.toBe(0);
  });

  it('keeps the settings of a sheet and checks the chosen person', async () => {
    expect(taskSettings({})).toEqual({ taskOnFail: false, taskDueDays: 3, taskAssigneeId: null, remedialLongreadId: null, remedialDueDays: 7, remedialRecheck: true });
    const prisma = (found: unknown) => ({ user: { findFirst: jest.fn(async () => found) } }) as unknown as PrismaService;
    await expect(assertTaskAssignee(prisma(null), 'o', 'u')).rejects.toThrow(BadRequestException);
    await expect(assertTaskAssignee(prisma({ id: 'u' }), 'o', 'u')).resolves.toBeUndefined();
    await expect(assertTaskAssignee(prisma(null), 'o', null)).resolves.toBeUndefined();
  });
});

describe('ChecklistTasksService', () => {
  const user = (id: string, roles: string[] = ['learner']) => ({ id, organizationId: 'o', roles }) as unknown as CurrentUser;
  const row = (patch: Record<string, unknown> = {}) => ({
    id: 't', instanceId: 'i', itemId: 'x', title: 'T', note: null, assigneeId: 'me', createdById: 'boss', dueAt: new Date(), status: 'open',
    resolution: null, photoObjectKey: null, resolvedAt: null, reviewComment: null, createdAt: new Date(),
    assignee: { firstName: 'Anna', lastName: 'Lee' }, instance: { checklist: { title: 'Opening' } }, ...patch,
  });
  const setup = (task: ReturnType<typeof row> | null) => {
    const findMany = jest.fn(async () => (task ? [row({ id: 'old', status: 'accepted' }), task] : []));
    const updateMany = jest.fn(async () => ({ count: 1 }));
    const notify = jest.fn(async () => ({}));
    const findFirst = jest.fn(async () => task);
    const prisma = { checklistTask: { findMany, findFirst, updateMany }, notification: { create: notify } } as unknown as PrismaService;
    const upload = { getObjectBytes: jest.fn(async () => Buffer.from('x')), uploadChecklistItemPhoto: jest.fn(async () => ({ objectKey: 'k' })), deleteObject: jest.fn(async () => undefined) };
    const access = { participantLearnerScope: jest.fn(async () => ({ id: 'team' })) };
    return { service: new ChecklistTasksService(prisma, upload as unknown as UploadService, access as unknown as ChecklistReviewAccessService), findMany, updateMany, notify, upload };
  };

  it('shows the open ones first and says what each person may do', async () => {
    const { service, findMany } = setup(row());
    const list = await service.list(user('me'));
    expect(list.map((task) => [task.id, task.canResolve, task.canReview])).toEqual([['t', true, false], ['old', false, false]]);
    expect(list[0]).toMatchObject({ assigneeName: 'Anna Lee', checklistTitle: 'Opening', hasPhoto: false });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'o', OR: [{ assigneeId: 'me' }, { createdById: 'me' }] } }));
    await service.list(user('m', ['manager']));
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ OR: expect.arrayContaining([{ assignee: { id: 'team' } }]) }) }));
    await service.list(user('a', ['admin']));
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { organizationId: 'o' } }));
  });

  it('lets only the assignee report an open task, and tells the reviewer', async () => {
    const { service, updateMany, notify } = setup(row());
    await service.resolve(user('me'), 't', 'mopped');
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 't', organizationId: 'o', status: 'open' }, data: expect.objectContaining({ status: 'done', resolution: 'mopped' }) }));
    expect(notify).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 'boss', type: 'checklist_task_done' }) });
    await expect(service.resolve(user('boss'), 't', '')).rejects.toThrow(ForbiddenException);
    await expect(setup(row({ status: 'done' })).service.resolve(user('me'), 't', '')).rejects.toThrow(ConflictException);
    await expect(setup(null).service.resolve(user('me'), 't', '')).rejects.toThrow(NotFoundException);
  });

  it('accepts or sends back a reported task, with words when sending back', async () => {
    const done = setup(row({ status: 'done' }));
    await done.service.review(user('boss'), 't', { accept: true });
    expect(done.notify).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 'me', type: 'checklist_task_accepted' }) });
    await done.service.review(user('boss'), 't', { accept: false, comment: 'again' });
    expect(done.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'open', reviewComment: 'again', resolvedAt: null }) }));
    await expect(done.service.review(user('boss'), 't', { accept: false })).rejects.toThrow(BadRequestException);
    await expect(done.service.review(user('me'), 't', { accept: true })).rejects.toThrow(ForbiddenException);
    await expect(setup(row()).service.review(user('boss'), 't', { accept: true })).rejects.toThrow(ConflictException);
  });

  it('keeps a photo of the fix, pictures only, and serves it', async () => {
    const { service, upload } = setup(row({ photoObjectKey: 'old-key' }));
    await expect(service.attachPhoto(user('me'), 't', undefined)).rejects.toThrow(BadRequestException);
    await expect(service.attachPhoto(user('me'), 't', { mimetype: 'text/html' } as Express.Multer.File)).rejects.toThrow(BadRequestException);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    await service.attachPhoto(user('me'), 't', { mimetype: 'image/png', originalname: 'a.png', size: png.length, buffer: png } as Express.Multer.File);
    expect(upload.deleteObject).toHaveBeenCalledWith('old-key');
    await expect(service.photo(user('me'), 't')).resolves.toMatchObject({ mimeType: 'image/jpeg' });
    await expect(setup(row()).service.photo(user('me'), 't')).rejects.toThrow(NotFoundException);
  });
});
