import { NotFoundException } from '@nestjs/common';
import { jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service.js';
import type { ManagerTeamScope } from '../manager-team-scope/public.js';
import { EmployeeCardOverviewService } from './employee-card-overview.service.js';

const organizationId = '11111111-1111-1111-1111-111111111111';
const userId = '22222222-2222-2222-2222-222222222222';
const past = new Date('2020-01-01T00:00:00Z');

function setup(person: unknown) {
  const userFindFirst = jest.fn(async () => person);
  const prisma = {
    user: { findFirst: userFindFirst },
    assignment: {
      findMany: jest.fn(async () => [
        { id: 'a1', courseId: 'c1', status: 'in_progress', dueAt: past, createdAt: new Date('2026-12-01T00:00:00Z'), updatedAt: new Date('2026-12-02T00:00:00Z'), course: { title: 'Касса' } },
        { id: 'a2', courseId: 'c2', status: 'completed', dueAt: null, createdAt: new Date('2026-11-01T00:00:00Z'), updatedAt: new Date('2026-11-10T00:00:00Z'), course: { title: 'Сервис' } },
        { id: 'a3', courseId: 'c3', status: 'cancelled', dueAt: past, createdAt: new Date('2026-10-01T00:00:00Z'), updatedAt: new Date('2026-10-02T00:00:00Z'), course: { title: 'Старый курс' } },
      ]),
    },
    progress: { findMany: jest.fn(async () => [{ courseId: 'c1' }]) },
    assessmentAttempt: { findMany: jest.fn(async () => [{ percentage: 80, completedAt: new Date('2026-12-05T00:00:00Z'), assessment: { title: 'Тест', mode: 'graded' } }]) },
    certificate: { findMany: jest.fn(async () => []) },
    lesson: { groupBy: jest.fn(async () => [{ courseId: 'c1', _count: { _all: 4 } }]) },
  } as unknown as PrismaService;
  const teamScope = { user: jest.fn(() => ({ managerScope: true })) } as unknown as ManagerTeamScope;
  return { service: new EmployeeCardOverviewService(prisma, teamScope), userFindFirst, teamScope };
}

const person = {
  id: userId, firstName: 'Бек', lastName: 'Сатов', middleName: null, email: 'bek@x.kz', phone: null, position: 'Кассир', status: 'active', lastLoginAt: null,
  departmentMemberships: [{ department: { name: 'Продажи' } }], memberships: [{ role: 'learner' }],
};

describe('EmployeeCardOverviewService (stage 28.4)', () => {
  it('counts courses, progress, the average score and builds the history, newest first', async () => {
    const { service } = setup(person);
    const result = await service.overview({ id: 'admin', organizationId, roles: ['admin'] } as never, userId);
    expect(result.subject).toMatchObject({ firstName: 'Бек', department: 'Продажи', roles: ['learner'], email: 'bek@x.kz' });
    expect(result.counts).toEqual({ assigned: 3, completed: 1, overdue: 1, averageScore: 80 });
    expect(result.courses.map((course) => [course.title, course.status, course.progress])).toEqual([['Касса', 'overdue', 25], ['Сервис', 'done', 100], ['Старый курс', 'cancelled', 0]]);
    expect(result.history.map((event) => event.kind)).toEqual(['test', 'assigned', 'completed', 'assigned', 'assigned']);
    expect(result.history[0]).toMatchObject({ title: 'Тест', score: 80 });
  });

  it('lets an administrator see anyone and limits a manager to their own team', async () => {
    const admin = setup(person);
    await admin.service.overview({ id: 'a', organizationId, roles: ['admin'] } as never, userId);
    expect(admin.teamScope.user).not.toHaveBeenCalled();
    const manager = setup(person);
    await manager.service.overview({ id: 'm', organizationId, roles: ['manager'] } as never, userId);
    expect(manager.teamScope.user).toHaveBeenCalled();
    expect(manager.userFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ managerScope: true }) }));
  });

  it('hides a technical address of a person without a mailbox and answers 404 for a stranger', async () => {
    const hidden = setup({ ...person, email: 'u1@no-email.invalid' });
    expect((await hidden.service.overview({ id: 'a', organizationId, roles: ['admin'] } as never, userId)).subject.email).toBeNull();
    const none = setup(null);
    await expect(none.service.overview({ id: 'a', organizationId, roles: ['admin'] } as never, userId)).rejects.toBeInstanceOf(NotFoundException);
  });
});
