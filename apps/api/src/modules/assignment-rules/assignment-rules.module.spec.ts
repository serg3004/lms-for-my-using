import { describe, expect, it, jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service.js';
import { announceJoined } from '../auth/user-invitation.js';
import { AssignmentRulesModule } from './assignment-rules.module.js';

describe('a person who accepted an invitation', () => {
  it('is settled: the dynamic groups and the auto-assignment rules run for them', async () => {
    const findMany = jest.fn<() => Promise<unknown[]>>().mockResolvedValue([]);
    const prisma = new Proxy({}, { get: () => ({ findMany, findFirst: jest.fn(async () => null), createMany: jest.fn(async () => ({ count: 0 })) }) }) as unknown as PrismaService;
    const person = { id: 'u1', organizationId: 'o1', firstName: 'A', lastName: 'B', email: 'a@b.c' };

    new AssignmentRulesModule().onModuleInit();
    await expect(announceJoined(prisma, { warn: () => undefined }, person, 'done')).resolves.toBe('done');

    expect(findMany).toHaveBeenCalled();
  });
});
