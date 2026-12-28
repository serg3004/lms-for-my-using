import { Reflector } from '@nestjs/core';

import { rolePolicies, rolesMetadataKey } from '../auth/public.js';
import { ChangelogController } from './changelog.controller.js';

describe('ChangelogController', () => {
  it('is open to the staff, not to learners (stage 28.10: the menu of a manager led to a closed page)', () => {
    const handler = Object.getOwnPropertyDescriptor(ChangelogController.prototype, 'list')?.value as () => unknown;
    expect(new Reflector().get(rolesMetadataKey, handler)).toEqual(['admin', 'manager', 'instructor', 'mentor']);
    expect(rolePolicies.changelogRead).not.toContain('learner');
  });

  it('returns the entries of the service', async () => {
    const entries = [{ pr: '1', section: 'Added', title: 'A', texts: { ru: 'а', en: 'a', kk: 'а', zh: '甲' } }];
    const controller = new ChangelogController({ list: async () => entries } as never);
    expect(await controller.list()).toEqual({ items: entries });
  });
});
