import { jest } from '@jest/globals';

import { PrismaService } from '../../database/prisma.service.js';
import { unrestrictedActor } from '../manager-team-scope/manager-team-scope.js';
import { UsersService } from './users.service.js';
import { noUserFields } from '../../testing/no-user-fields.js';

const organizationId = '11111111-1111-1111-1111-111111111111';
const sales = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const callCentre = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const other = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const group = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

function setup() {
  const findMany = jest.fn(async () => []);
  const count = jest.fn(async () => 0);
  const departments = jest.fn(async () => [{ id: sales, parentId: null }, { id: callCentre, parentId: sales }, { id: other, parentId: null }]);
  const prisma = { user: { findMany, count }, department: { findMany: departments } } as unknown as PrismaService;
  return { service: new UsersService(prisma, undefined, undefined, undefined, noUserFields), findMany, count };
}

describe('UsersService.listUsers filters of the people list (stage 28.4)', () => {
  it('filters by role on the server, and the count uses the same filter', async () => {
    const { service, findMany, count } = setup();
    await service.listUsers(unrestrictedActor(organizationId), 1, 20, undefined, undefined, { role: 'manager' });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ memberships: { some: { role: 'manager' } } }) }));
    expect(count).toHaveBeenCalledWith({ where: expect.objectContaining({ memberships: { some: { role: 'manager' } } }) });
  });

  it('takes a department together with the departments below it, and not the others', async () => {
    const { service, findMany } = setup();
    await service.listUsers(unrestrictedActor(organizationId), 1, 20, undefined, undefined, { departmentId: sales });
    const call = findMany.mock.calls[0] as unknown as [{ where: { departmentMemberships: { some: { departmentId: { in: string[] }; effectiveTo: null } } } }];
    expect([...call[0].where.departmentMemberships.some.departmentId.in].sort()).toEqual([callCentre, sales].sort());
    expect(call[0].where.departmentMemberships.some.effectiveTo).toBeNull();
  });

  it('filters by an active member of a group and shows the department and groups in each row', async () => {
    const { service, findMany } = setup();
    findMany.mockResolvedValueOnce([{
      id: 'u1', email: 'a@x.kz', firstName: 'Айгерим', lastName: 'Ахметова',
      departmentMemberships: [{ department: { id: sales, name: 'Продажи' } }], groupMemberships: [{ group: { id: group, name: 'Новички' } }],
    }] as never);
    const result = await service.listUsers(unrestrictedActor(organizationId), 1, 20, undefined, undefined, { groupId: group });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ groupMemberships: { some: { groupId: group, deletedAt: null } } }) }));
    expect(result.items[0]).toMatchObject({ department: { id: sales, name: 'Продажи' }, groups: [{ id: group, name: 'Новички' }] });
    expect(result.items[0]).not.toHaveProperty('departmentMemberships');
  });
});
