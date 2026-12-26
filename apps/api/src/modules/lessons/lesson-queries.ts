import type { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { lessonWithCourseSelect } from './lesson-select.js';
import type { LessonListQuery } from './lessons.schemas.js';

/** What a list leaves out: a switched-off type and the lessons the person may not see. */
type Hidden = Prisma.LessonWhereInput;

/** The conditions of the task list; the type is left out of `base` so that the counters of types can be counted over it. */
function listFilters(organizationId: string, hidden: Hidden, query: Pick<LessonListQuery, 'q' | 'courseId' | 'status' | 'folderId'>) {
  const needle = query.q?.trim();
  return {
    organizationId,
    deletedAt: null,
    ...hidden,
    ...(query.courseId ? { courseId: query.courseId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.folderId ? { folderId: query.folderId === 'root' ? null : query.folderId } : {}),
    ...(needle ? { OR: [{ title: { contains: needle, mode: 'insensitive' as const } }, { slug: { contains: needle, mode: 'insensitive' as const } }] } : {}),
  };
}

export async function listLessonPage(prisma: PrismaService, organizationId: string, hidden: Hidden, query: LessonListQuery) {
  const { page, pageSize } = query;
  const base = listFilters(organizationId, hidden, query);
  const where = { ...base, ...(query.type ? { type: query.type } : {}) };
  const [items, total, byType] = await Promise.all([
    prisma.lesson.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize, select: lessonWithCourseSelect }),
    prisma.lesson.count({ where }),
    prisma.lesson.groupBy({ by: ['type'], where: base, _count: { _all: true } }),
  ]);
  const typeCounts: Record<string, number> = Object.fromEntries(byType.map((row) => [row.type, row._count._all]));
  return { items, page, pageSize, total, typeCounts: { all: byType.reduce((sum, row) => sum + row._count._all, 0), ...typeCounts } };
}

export async function lessonBoardColumns(prisma: PrismaService, organizationId: string, hidden: Hidden, query: Omit<LessonListQuery, 'page' | 'pageSize'>) {
  const base = { ...listFilters(organizationId, hidden, query), ...(query.type ? { type: query.type } : {}) };
  const statuses = ['draft', 'published', 'archived'] as const;
  const columns = await Promise.all(statuses.map(async (status) => {
    const [total, items] = await Promise.all([
      prisma.lesson.count({ where: { ...base, status } }),
      prisma.lesson.findMany({ where: { ...base, status }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 12, select: lessonWithCourseSelect }),
    ]);
    return { status, total, items };
  }));
  return { columns };
}
