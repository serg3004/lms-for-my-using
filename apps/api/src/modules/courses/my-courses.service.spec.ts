import { jest } from '@jest/globals';

import { MyCoursesService } from './my-courses.service.js';

const person = { id: 'user-1', organizationId: 'org-1' };
const rows = (value: unknown[]) => jest.fn<(args: unknown) => Promise<unknown[]>>().mockResolvedValue(value);

describe('MyCoursesService', () => {
  it('lists assigned and started courses, with assignments that come from a group or a department above', async () => {
    const findMany = rows([{ id: 'course-1' }]);
    const prisma = {
      departmentMembership: { findMany: rows([{ departmentId: 'shop' }]) },
      department: { findMany: rows([{ id: 'shop', parentId: 'region' }, { id: 'region', parentId: 'company' }, { id: 'company', parentId: null }]) },
      course: { findMany, count: jest.fn<() => Promise<number>>().mockResolvedValue(1) },
    };

    await expect(new MyCoursesService(prisma as never).list(person, 2, 10)).resolves.toEqual({ items: [{ id: 'course-1' }], page: 2, pageSize: 10, total: 1 });

    const call = findMany.mock.calls[0]![0] as { where: Record<string, unknown>; skip: number };
    expect(call.skip).toBe(10);
    expect(call.where).toMatchObject({ organizationId: 'org-1', deletedAt: null, status: { not: 'draft' } });
    expect(call.where['OR']).toEqual([
      { assignments: { some: { deletedAt: null, OR: [
        { userId: 'user-1' },
        { group: { members: { some: { userId: 'user-1', deletedAt: null } } } },
        { departmentId: { in: ['shop'] } },
        { departmentId: { in: ['region', 'company'] }, includeDescendants: true },
      ] } } },
      { progress: { some: { userId: 'user-1', deletedAt: null } } },
      { assessmentAttempts: { some: { userId: 'user-1', deletedAt: null } } },
      { certificates: { some: { userId: 'user-1' } } },
    ]);
  });
});
