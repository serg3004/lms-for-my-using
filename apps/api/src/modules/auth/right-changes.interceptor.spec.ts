import { describe, expect, it, jest } from '@jest/globals';
import { firstValueFrom, of } from 'rxjs';

import type { PrismaService } from '../../database/prisma.service.js';
import { RightChangesInterceptor } from './right-changes.interceptor.js';

const person = { id: 'u1', organizationId: 'o1', roles: ['instructor'] };
const answer = (prisma?: unknown) => firstValueFrom(new RightChangesInterceptor(prisma as PrismaService).intercept({} as never, { handle: () => of(person as never) }));

describe('the rights that go with the person’s own answer', () => {
  it('says nothing when the organisation changed nothing', async () => {
    const prisma = { roleRightOverride: { count: jest.fn(async () => 0) } };
    await expect(answer(prisma)).resolves.toEqual(person);
  });

  it('names what the matrix took from the role', async () => {
    const rows = [{ roleKey: 'instructor', rightKey: 'course.edit', granted: false }];
    const prisma = {
      roleRightOverride: { count: jest.fn(async () => 1), findMany: jest.fn(async () => rows) },
      organization: { findFirst: jest.fn(async () => ({ customRolesEnabled: false })) },
    };
    await expect(answer(prisma)).resolves.toEqual({ ...person, rights: { granted: [], revoked: ['course.edit'] } });
  });
});
