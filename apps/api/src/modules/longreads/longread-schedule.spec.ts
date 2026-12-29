import { jest } from '@jest/globals';
import { ConflictException } from '@nestjs/common';

import { LongreadScheduleService } from './longread-schedule.service.js';

const now = new Date('2027-01-10T10:00:00Z');
const row = { id: 'doc', organizationId: 'org', longreadId: 'l', draftRevision: 3, publishAt: new Date('2027-01-10T09:59:00Z'), publishById: 'anna' };

function subject(publish: () => Promise<unknown>, role = 'instructor') {
  const documents = { findMany: jest.fn(async () => [row]), findFirst: jest.fn(async () => ({ id: 'doc', publishAt: null })), update: jest.fn(), updateMany: jest.fn(async () => ({ count: 1 })) };
  const notification = { create: jest.fn<(input: { data: { type: string; link: string } }) => Promise<void>>(async () => undefined) };
  const prisma = {
    longreadDocument: documents, notification,
    longread: { findFirst: jest.fn(async () => ({ title: 'Safety' })) },
    user: { findFirst: jest.fn(async () => ({ id: 'anna', memberships: [{ role }] })) },
    organization: { findFirst: jest.fn(async () => ({ customRolesEnabled: false })) },
    membership: { findMany: jest.fn(async () => [{ role }]) },
    userCustomRoleAssignment: { findMany: jest.fn(async () => []) },
  };
  const entities = { assertAuthor: jest.fn(async () => undefined) };
  const versions = { publish: jest.fn(publish), publishCheck: jest.fn(async () => ({ reasons: [] })) };
  const audit = { record: jest.fn(async () => undefined) };
  return { documents, notification, versions, service: new LongreadScheduleService(prisma as never, entities as never, versions as never, audit as never) };
}

describe('planned publishing of a longread', () => {
  it('accepts only a time ahead within a year', async () => {
    const { service, documents } = subject(async () => undefined);
    const user = { id: 'anna', organizationId: 'org', roles: ['instructor'] } as never;
    await expect(service.set('l', user, new Date('2027-01-09T00:00:00Z'), now)).rejects.toThrow('coming year');
    await expect(service.set('l', user, new Date('2029-01-01T00:00:00Z'), now)).rejects.toThrow('coming year');
    expect(documents.update).not.toHaveBeenCalled();
    await expect(service.set('l', user, new Date('2027-01-11T00:00:00Z'), now)).resolves.toEqual({ publishAt: new Date('2027-01-11T00:00:00Z'), reasons: [] });
    expect(documents.update).toHaveBeenCalledWith({ where: { id: 'doc' }, data: { publishAt: new Date('2027-01-11T00:00:00Z'), publishById: 'anna' } });
  });

  it('publishes a due draft once and tells who planned it', async () => {
    const { service, versions, notification } = subject(async () => undefined);
    await expect(service.runDue(now)).resolves.toBe(1);
    expect(versions.publish).toHaveBeenCalledWith({ longreadId: 'l' }, 'org', 3, 'anna');
    expect(notification.create.mock.calls[0]![0].data).toMatchObject({ type: 'longread_schedule_published', link: '/instructor/longreads/l' });
  });

  it('reports a refusal, and does not publish for someone who lost the right', async () => {
    const refused = subject(async () => { throw new Error('unfinished blocks'); });
    await expect(refused.service.runDue(now)).resolves.toBe(0);
    expect(refused.notification.create.mock.calls[0]![0].data.type).toBe('longread_schedule_failed');
    const demoted = subject(async () => undefined, 'learner');
    await expect(demoted.service.runDue(now)).resolves.toBe(0);
    expect(demoted.versions.publish).not.toHaveBeenCalled();
  });

  it('tries again later when the draft was being saved at that very moment', async () => {
    const { service, documents, notification } = subject(async () => { throw new ConflictException({ message: 'Revision conflict', currentRevision: 4 }); });
    await expect(service.runDue(now)).resolves.toBe(0);
    expect(documents.updateMany).toHaveBeenLastCalledWith({ where: { id: 'doc', publishAt: null }, data: { publishAt: row.publishAt, publishById: 'anna' } });
    expect(notification.create).not.toHaveBeenCalled();
  });
});
