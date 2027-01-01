import { Prisma } from '@prisma/client';

import { organizationCapabilities } from './capabilities.js';

describe('organization capability registry', () => {
  it('names every section switch of the organization', () => {
    const organization = Prisma.dmmf.datamodel.models.find((model) => model.name === 'Organization')!;
    const switches = organization.fields.filter((field) => field.type === 'Boolean' && field.name.endsWith('Enabled')).map((field) => field.name);
    expect([...switches].sort()).toEqual([...Object.values(organizationCapabilities)].sort());
  });
});
