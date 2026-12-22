import { ConflictException, NotFoundException } from '@nestjs/common';

import { ensureIdentityUser } from './account-switch.js';

type Row = Record<string, unknown>;

function db(options: { existing?: Row | null; origin?: Row | null; clash?: boolean }) {
  const created: Row[] = [];
  const memberships: Row[] = [];
  const client = {
    user: {
      findFirst: async (args: { where: { organizationId?: string; email?: string } }) => {
        if (args.where.email !== undefined) return options.clash ? { id: 'someone' } : null;
        return args.where.organizationId !== undefined ? options.existing ?? null : options.origin ?? null;
      },
      update: async () => ({}),
      create: async ({ data }: { data: Row }) => (created.push(data), { id: 'new-user' }),
    },
    membership: { upsert: async ({ create }: { create: Row }) => (memberships.push(create), {}), create: async ({ data }: { data: Row }) => (memberships.push(data), {}) },
  };
  return { client: client as never, created, memberships };
}

describe('ensureIdentityUser', () => {
  it('reuses the owner row of the space and makes sure it is an administrator', async () => {
    const { client, created, memberships } = db({ existing: { id: 'row', status: 'active' } });
    await expect(ensureIdentityUser(client, 'identity', 'org-b')).resolves.toEqual({ id: 'row' });
    expect(created).toEqual([]);
    expect(memberships).toEqual([{ organizationId: 'org-b', userId: 'row', role: 'admin' }]);
  });

  it('creates the owner row with a password nobody knows and the administrator role', async () => {
    const { client, created, memberships } = db({ origin: { email: 'o@example.test', firstName: 'O', lastName: 'W', middleName: null, locale: 'ru', timezone: 'Asia/Almaty' } });
    await ensureIdentityUser(client, 'identity', 'org-b');
    expect(created[0]).toMatchObject({ organizationId: 'org-b', accountIdentityId: 'identity', email: 'o@example.test', status: 'active' });
    expect(String(created[0]?.['passwordHash'])).not.toBe('');
    expect(memberships).toEqual([{ organizationId: 'org-b', userId: 'new-user', role: 'admin' }]);
  });

  it('says so when the owner email already belongs to another person of that space', async () => {
    const { client } = db({ origin: { email: 'o@example.test', firstName: 'O', lastName: 'W', middleName: null, locale: 'ru', timezone: 'Asia/Almaty' }, clash: true });
    await expect(ensureIdentityUser(client, 'identity', 'org-b')).rejects.toBeInstanceOf(ConflictException);
  });

  it('fails when the owner has no row anywhere', async () => {
    const { client } = db({});
    await expect(ensureIdentityUser(client, 'identity', 'org-b')).rejects.toBeInstanceOf(NotFoundException);
  });
});
