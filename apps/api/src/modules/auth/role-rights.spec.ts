import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { canChange, carrierOf, DEFAULT_HOLDERS, RIGHT_KEYS, roleHolds, type RightOverride } from '@lms/shared/role-rights';

import { controllerEntries } from '../../testing/api-policy-controllers.js';
import { rightOfRequest, rightRoutes } from './right-routes.js';
import { RolesGuard } from './roles.guard.js';
import { rolesMetadataKey, type UserRole } from './roles.js';

function routeOf(route: string) {
  const [name, method] = route.split('.');
  const Controller = controllerEntries.find((entry) => entry.Controller.name === name)?.Controller;
  const handler = Controller && (Object.getOwnPropertyDescriptor(Controller.prototype, method!)?.value as (() => unknown) | undefined);
  return { Controller, handler };
}

function ask(route: string, role: UserRole, overrides: RightOverride[], body: unknown = {}) {
  const { Controller, handler } = routeOf(route);
  const prisma = {
    membership: { findMany: async () => [{ role }] },
    organization: { findFirst: async () => ({ customRolesEnabled: false }) },
    roleRightOverride: { findMany: async (query: { where: { rightKey?: string } }) => overrides.filter((item) => item.right === query.where.rightKey).map((item) => ({ roleKey: item.role, rightKey: item.right, granted: item.granted })) },
  };
  const request = { body, currentUser: { id: 'user-id', organizationId: 'org-id', email: 'a@b.example', roles: [role] } };
  const context = { getClass: () => Controller, getHandler: () => handler, switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
  const guard = new RolesGuard(prisma as never, new Reflector());
  return { answer: guard.canActivate(context), request };
}

describe('matrix «Роли и права» (stage 28.9)', () => {
  it('lists only routes that exist, and every right that may be given can open each of its routes', () => {
    for (const right of RIGHT_KEYS) {
      expect({ right, routes: (rightRoutes[right] ?? []).length > 0 || right === 'user.delete' }).toEqual({ right, routes: true });
      for (const route of rightRoutes[right] ?? []) {
        const { handler } = routeOf(route);
        expect({ route, exists: Boolean(handler) }).toEqual({ route, exists: true });
        const carrier = carrierOf(right);
        if (carrier) expect({ route, roles: Reflect.getMetadata(rolesMetadataKey, handler!) as UserRole[] }).toEqual({ route, roles: expect.arrayContaining([carrier]) });
      }
    }
  });

  it('keeps the administrator whole and the settings with them', () => {
    for (const right of RIGHT_KEYS) {
      expect(canChange('admin', right)).toBe(false);
      expect(roleHolds('admin', right, [{ role: 'admin', right, granted: false }])).toBe(true);
    }
    for (const right of RIGHT_KEYS.filter((key) => key.startsWith('set.') || key === 'dash.view')) {
      expect(['manager', 'instructor', 'mentor', 'learner', 'custom'].filter((role) => canChange(role as never, right))).toEqual([]);
    }
    expect(RIGHT_KEYS).toHaveLength(30);
    expect(Object.values(DEFAULT_HOLDERS).every((roles) => roles.includes('admin'))).toBe(true);
  });

  it('separates blocking from deleting a person, also in bulk actions', () => {
    expect(rightOfRequest('UsersController.updateUserStatus', { status: 'archived' })).toBe('user.delete');
    expect(rightOfRequest('UsersController.updateUserStatus', { status: 'suspended' })).toBe('user.status');
    expect(rightOfRequest('UsersController.runBulkAction', { action: 'archive' })).toBe('user.delete');
    expect(rightOfRequest('UsersController.runBulkAction', { action: 'activate' })).toBe('user.status');
    expect(rightOfRequest('UsersController.runBulkAction', { action: 'move' })).toBe('user.edit');
  });

  it('refuses a right that was taken from the role and leaves the rest', async () => {
    const overrides = [{ role: 'manager', right: 'user.delete', granted: false }];
    await expect(ask('UsersController.updateUserStatus', 'manager', overrides, { status: 'archived' }).answer).rejects.toBeInstanceOf(ForbiddenException);
    await expect(ask('UsersController.updateUserStatus', 'manager', overrides, { status: 'suspended' }).answer).resolves.toBe(true);
    await expect(ask('UsersController.updateUserStatus', 'admin', overrides, { status: 'archived' }).answer).resolves.toBe(true);
  });

  it('keeps archiving with the administrator until the right is given, then tells the service which right opened the request', async () => {
    const body = { status: 'archived' };
    const plain = ask('UsersController.updateUserStatus', 'manager', [], body);
    await expect(plain.answer).resolves.toBe(true);
    expect((plain.request.currentUser as { givenRight?: string }).givenRight).toBeUndefined();

    const given = ask('UsersController.updateUserStatus', 'mentor', [{ role: 'mentor', right: 'user.delete', granted: true }], body);
    await expect(given.answer).resolves.toBe(true);
    expect(given.request.currentUser).toMatchObject({ roles: ['mentor', 'manager'], givenRight: 'user.delete' });
    await expect(ask('UsersController.getStatusImpact', 'mentor', [{ role: 'mentor', right: 'user.delete', granted: true }]).answer).resolves.toBe(true);
    await expect(ask('UsersController.getStatusImpact', 'mentor', []).answer).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('gives a right with the width of the role that has it by default', async () => {
    const overrides = [{ role: 'mentor', right: 'course.edit', granted: true }];
    await expect(ask('CoursesController.createCourse', 'mentor', []).answer).rejects.toBeInstanceOf(ForbiddenException);
    const given = ask('CoursesController.createCourse', 'mentor', overrides);
    await expect(given.answer).resolves.toBe(true);
    expect(given.request.currentUser.roles).toEqual(['mentor', 'instructor']);
    await expect(ask('CoursesController.deleteCourse', 'mentor', overrides).answer).rejects.toBeInstanceOf(ForbiddenException);
  });
});
