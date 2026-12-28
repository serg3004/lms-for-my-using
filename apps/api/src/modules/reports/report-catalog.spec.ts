import type { PrismaService } from '../../database/prisma.service.js';
import type { ProgressReportService } from './progress-report.service.js';
import { listTemplates, REPORT_TEMPLATE_IDS, runTemplate } from './report-catalog.js';

/** A database that holds nothing but what a test puts into it. */
function emptyPrisma(found: Record<string, unknown[]> = {}) {
  return new Proxy({}, {
    get: (_target, model: string) => ({
      findMany: () => Promise.resolve(found[model] ?? []),
      findFirst: () => Promise.resolve(null),
      groupBy: () => Promise.resolve([]),
      count: () => Promise.resolve(0),
    }),
  }) as unknown as PrismaService;
}

const none = () => Promise.resolve({ rows: [], truncated: false });
const progress = new Proxy({}, { get: () => none }) as unknown as ProgressReportService;

const context = (prisma: PrismaService) => ({
  prisma, progress, actor: { id: 'u1', organizationId: 'o1', roles: ['admin' as const] }, organizationId: 'o1', config: {}, lang: 'ru' as const,
});

describe('the catalogue of ready-made reports', () => {
  it('names every report and its columns in each language', () => {
    for (const lang of ['ru', 'en', 'kk', 'zh'] as const) {
      const list = listTemplates(lang);
      expect(list.map((item) => item.id)).toEqual([...REPORT_TEMPLATE_IDS]);
      expect(list.every((item) => item.title && item.columns.length > 0)).toBe(true);
    }
  });

  it('gives an empty table for every report of an empty organization', async () => {
    for (const id of REPORT_TEMPLATE_IDS) {
      const result = await runTemplate(context(emptyPrisma()), id);
      expect(result).not.toBeNull();
    }
  });

  it('lists the marks of presence with the names of both people', async () => {
    const prisma = emptyPrisma({
      auditLog: [{ createdAt: new Date('2026-12-01T09:30:00Z'), targetId: 'u2', actorId: 'u3' }],
      user: [
        { id: 'u2', firstName: 'Айгерим', lastName: 'Ахметова', email: 'a@example.test', departmentMemberships: [{ department: { name: 'Касса' } }] },
        { id: 'u3', firstName: 'Иван', lastName: 'Петров', email: 'b@example.test', departmentMemberships: [] },
      ],
    });
    const result = await runTemplate(context(prisma), 'mrk');
    expect(result?.rows).toEqual([['2026-12-01 09:30', 'Ахметова Айгерим', 'Касса', 'Петров Иван']]);
  });

  it('does not know a report that is not in the catalogue', async () => {
    await expect(runTemplate(context(emptyPrisma()), 'none')).resolves.toBeNull();
  });
});
