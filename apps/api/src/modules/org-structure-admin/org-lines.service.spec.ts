import type { PrismaService } from '../../database/prisma.service.js';
import { OrgLinesService } from './org-lines.service.js';

const prisma = { department: { findMany: async () => [{ id: 'd1', parentId: null, name: 'Компания' }] } } as unknown as PrismaService;
const check = async (text: string) => (await new OrgLinesService(prisma).run('o1', 'u1', text, false)).lines;

describe('the list of departments', () => {
  it('nests by indentation, with spaces or tabs, and keeps a slash of a name', async () => {
    await expect(check('Компания\n  RG Operations\n\t\tВахта (8/23)\n  - Бухгалтерия')).resolves.toEqual([
      { path: ['Компания'], exists: true },
      { path: ['Компания', 'RG Operations'], exists: false },
      { path: ['Компания', 'Бухгалтерия'], exists: false },
      { path: ['Компания', 'RG Operations', 'Вахта (8/23)'], exists: false },
    ]);
  });

  it('still takes the levels divided by « / » when nothing is indented', async () => {
    await expect(check('Компания / Астана / Касса')).resolves.toEqual([
      { path: ['Компания'], exists: true },
      { path: ['Компания', 'Астана'], exists: false },
      { path: ['Компания', 'Астана', 'Касса'], exists: false },
    ]);
  });
});
