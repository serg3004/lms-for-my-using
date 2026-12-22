import { ConflictException, ForbiddenException } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';
import { AccountsService } from './accounts.service.js';

const actor = { id: 'user-1', organizationId: 'org-a', email: 'owner@example.test', firstName: 'Owner', lastName: 'One', roles: ['admin'] } as unknown as CurrentUser;
const audit = { record: async () => undefined };

function build(options: { owner: boolean; active?: number; space?: { id: string; name: string; status: string } | null }) {
  const calls: string[] = [];
  const prisma = {
    organization: {
      findFirst: async (args: { where: { id?: string } }) => (args.where.id === 'org-a' ? { id: 'org-a', accountId: 'acc', plan: 'trial' } : options.space === undefined ? { id: 'org-b', name: 'B', status: 'active' } : options.space),
      count: async () => options.active ?? 2,
      update: async () => (calls.push('update'), {}),
    },
    accountIdentity: { findFirst: async () => ({ id: 'identity', isOwner: options.owner, accountId: 'acc' }) },
    session: { updateMany: async () => (calls.push('sessions'), {}) },
    $transaction: async (items: unknown[]) => items,
  } as unknown as PrismaService;
  return { service: new AccountsService(prisma, {} as never, audit as never), calls };
}

describe('AccountsService guards', () => {
  it('lets only the account owner create, rename, archive and restore spaces', async () => {
    const { service } = build({ owner: false });
    await expect(service.create(actor, { name: 'New' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.update(actor, 'org-b', { name: 'X' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.archive(actor, 'org-b')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.restore(actor, 'org-b')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses a view-only, kiosk or inspector session even for the owner', async () => {
    const { service } = build({ owner: true });
    await expect(service.create({ ...actor, viewAs: { actorId: 'x', actorName: 'x' } } as CurrentUser, { name: 'New' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.create({ ...actor, kiosk: true } as CurrentUser, { name: 'New' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('does not archive the space the owner stands in or the last active space', async () => {
    const standing = build({ owner: true, space: { id: 'org-a', name: 'A', status: 'active' } });
    await expect(standing.service.archive(actor, 'org-a')).rejects.toBeInstanceOf(ConflictException);
    expect(standing.calls).toEqual([]);
    const last = build({ owner: true, active: 1 });
    await expect(last.service.archive(actor, 'org-b')).rejects.toBeInstanceOf(ConflictException);
    expect(last.calls).toEqual([]);
  });

  it('archives another space and ends its sessions', async () => {
    const { service, calls } = build({ owner: true });
    await expect(service.archive(actor, 'org-b')).resolves.toEqual({ id: 'org-b' });
    expect(calls).toEqual(['update', 'sessions']);
  });
});
