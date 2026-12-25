import { jest } from '@jest/globals';

import { PrismaService } from '../../database/prisma.service.js';
import { lessonListQuerySchema } from './lessons.schemas.js';
import { LessonsService } from './lessons.service.js';

const organizationId = '11111111-1111-1111-1111-111111111111';
const courseId = '22222222-2222-2222-2222-222222222222';

function build(longreadsOn = true) {
  const findMany = jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue([]);
  const count = jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue(0);
  const groupBy = jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue([{ type: 'text', _count: { _all: 3 } }, { type: 'video', _count: { _all: 2 } }]);
  const prisma = { lesson: { findMany, count, groupBy } } as unknown as PrismaService;
  const service = new LessonsService(prisma, undefined, { isEnabled: async () => longreadsOn } as never);
  return { service, findMany, count, groupBy };
}

describe('Task list and board (stage 28.3)', () => {
  it('filters the list and counts the types over everything except the chosen type', async () => {
    const { service, findMany, groupBy } = build();
    const query = lessonListQuerySchema.parse({ q: ' касса ', courseId, status: 'published', type: 'video', folderId: 'root' });
    const result = await service.listAllLessons(organizationId, query);
    const where = findMany.mock.calls[0]![0].where;
    expect(where).toMatchObject({ organizationId, deletedAt: null, courseId, status: 'published', type: 'video', folderId: null });
    expect(where.OR).toHaveLength(2);
    expect(groupBy.mock.calls[0]![0].where.type).toBeUndefined();
    expect(result.typeCounts).toEqual({ all: 5, text: 3, video: 2 });
    expect(findMany.mock.calls[0]![0].orderBy).toEqual([{ createdAt: 'desc' }, { id: 'asc' }]);
  });

  it('hides longreads from the list while the section is off for the organization', async () => {
    const { service, findMany } = build(false);
    await service.listAllLessons(organizationId, lessonListQuerySchema.parse({}));
    expect(findMany.mock.calls[0]![0].where.type).toEqual({ not: 'longread' });
  });

  it('builds the board with a column per status and the real size of each column', async () => {
    const { service, findMany, count } = build();
    count.mockResolvedValueOnce(30).mockResolvedValueOnce(4).mockResolvedValueOnce(0);
    const board = await service.lessonBoard(organizationId, {});
    expect(board.columns.map((column) => column.status)).toEqual(['draft', 'published', 'archived']);
    expect(board.columns.map((column) => column.total)).toEqual([30, 4, 0]);
    expect(findMany.mock.calls.every(([args]) => (args as { take: number }).take === 12)).toBe(true);
  });
});
