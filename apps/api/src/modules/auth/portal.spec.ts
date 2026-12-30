import 'reflect-metadata';

import { jest } from '@jest/globals';

import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { CurrentUser, UserRole } from './auth.schemas.js';
import { EffectivePermissionsLookup } from './effective-permissions.loader.js';
import { asPortalUser } from './portal.js';
import { RolesGuard } from './roles.guard.js';
import { Roles } from './roles.js';

const userWith = (roles: UserRole[]) => ({ id: 'u1', organizationId: 'o1', roles }) as unknown as CurrentUser;

describe('asPortalUser (plan 28.12)', () => {
  it('answers a member of staff as a learner for a portal request', () => {
    for (const role of ['admin', 'manager', 'instructor', 'mentor'] as UserRole[]) {
      expect(asPortalUser(userWith([role]), { 'x-lms-portal': 'learner' })).toMatchObject({ roles: ['learner'], portal: true });
    }
  });

  it('leaves everybody else and every other request as they are', () => {
    const learner = userWith(['learner']);
    const manager = userWith(['manager']);

    expect(asPortalUser(learner, { 'x-lms-portal': 'learner' })).toBe(learner);
    expect(asPortalUser(manager, {})).toBe(manager);
    expect(asPortalUser(manager, { 'x-lms-portal': 'admin' })).toBe(manager);
  });
});

class Routes {
  @Roles('admin', 'manager')
  staff() {}

  @Roles('learner')
  mine() {}
}

function contextFor(method: keyof Routes, currentUser: CurrentUser) {
  const request = { currentUser };
  return {
    getHandler: () => Routes.prototype[method],
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard with a portal request (plan 28.12)', () => {
  // The person's membership says manager; neither it nor a custom role may count while the request is a portal one.
  const findMany = jest.fn(async () => [{ role: 'manager' }]);
  const forUser = jest.fn();
  const guard = new RolesGuard(
    { membership: { findMany }, roleRightOverride: { findMany: async () => [] } } as never,
    new Reflector(),
    { forUser } as unknown as EffectivePermissionsLookup,
  );
  const portalUser = asPortalUser(userWith(['manager']), { 'x-lms-portal': 'learner' });

  it('gives the rights of a learner and none of the staff ones', async () => {
    await expect(guard.canActivate(contextFor('mine', portalUser))).resolves.toBe(true);
    await expect(guard.canActivate(contextFor('staff', portalUser))).rejects.toBeInstanceOf(ForbiddenException);
    expect(findMany).not.toHaveBeenCalled();
    expect(forUser).not.toHaveBeenCalled();
  });
});
