import { Reflector } from '@nestjs/core';

import { rolePolicies, rolesMetadataKey } from '../auth/public.js';
import { ChangelogController } from './changelog.controller.js';

describe('ChangelogController', () => {
  it('is open to the administrator only', () => {
    const handler = Object.getOwnPropertyDescriptor(ChangelogController.prototype, 'list')?.value as () => unknown;
    expect(new Reflector().get(rolesMetadataKey, handler)).toEqual(['admin']);
    expect(rolePolicies.changelogRead).toEqual(['admin']);
  });

  it('returns the entries of the service', async () => {
    const entries = [{ pr: '1', section: 'Added', title: 'A', texts: { ru: 'а', en: 'a', kk: 'а', zh: '甲' } }];
    const controller = new ChangelogController({ list: async () => entries } as never);
    expect(await controller.list()).toEqual({ items: entries });
  });
});
