import { BadRequestException } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service.js';

export type RefType = 'course' | 'assessment' | 'checklist' | 'longread' | 'material';

type RefHolder = { refType: string | null; refId: string | null };

/** The current titles of the library objects the items point at, by `type:id`. */
export async function refTitles(prisma: PrismaService, organizationId: string, items: RefHolder[]) {
  const ids = (type: RefType) => [...new Set(items.filter((item) => item.refType === type && item.refId).map((item) => item.refId!))];
  const where = (list: string[]) => ({ id: { in: list }, organizationId, deletedAt: null });
  const select = { id: true, title: true } as const;
  const [courses, assessments, checklists, longreads, materials] = await Promise.all([
    ids('course').length ? prisma.course.findMany({ where: where(ids('course')), select }) : [],
    ids('assessment').length ? prisma.assessment.findMany({ where: where(ids('assessment')), select }) : [],
    ids('checklist').length ? prisma.checklist.findMany({ where: where(ids('checklist')), select }) : [],
    ids('longread').length ? prisma.longread.findMany({ where: where(ids('longread')), select }) : [],
    ids('material').length ? prisma.courseMaterial.findMany({ where: where(ids('material')), select }) : [],
  ]);
  const titles = new Map<string, string>();
  for (const [type, rows] of [['course', courses], ['assessment', assessments], ['checklist', checklists], ['longread', longreads], ['material', materials]] as const) {
    for (const row of rows) titles.set(`${type}:${row.id}`, row.title);
  }
  return titles;
}

/** The author's name and, for a course, how many people it is assigned to (the reference shows both in the table of a project). */
export async function itemAuthorsAndAssignments(prisma: PrismaService, organizationId: string, rows: Array<RefHolder & { createdById: string | null }>) {
  const authorIds = [...new Set(rows.map((row) => row.createdById).filter((id): id is string => Boolean(id)))];
  const authors = authorIds.length ? await prisma.user.findMany({ where: { id: { in: authorIds }, organizationId }, select: { id: true, firstName: true, lastName: true } }) : [];
  const authorName = new Map(authors.map((user) => [user.id, `${user.lastName} ${user.firstName}`.trim()]));
  const courseIds = [...new Set(rows.filter((row) => row.refType === 'course' && row.refId).map((row) => row.refId!))];
  const assigned = courseIds.length ? await prisma.assignment.groupBy({ by: ['courseId'], where: { organizationId, courseId: { in: courseIds }, status: { not: 'cancelled' } }, _count: { _all: true } }) : [];
  const assignedTo = new Map(assigned.map((row) => [row.courseId, row._count._all]));
  return { authorName, assignedTo };
}

/** The title of a library object a record may point at; a missing or deleted object is refused. */
export async function checkRef(prisma: PrismaService, organizationId: string, refType: RefType, refId: string): Promise<string> {
  const where = { id: refId, organizationId, deletedAt: null };
  const found = refType === 'course' ? await prisma.course.findFirst({ where, select: { title: true } })
    : refType === 'assessment' ? await prisma.assessment.findFirst({ where, select: { title: true } })
      : refType === 'checklist' ? await prisma.checklist.findFirst({ where, select: { title: true } })
        : refType === 'material' ? await prisma.courseMaterial.findFirst({ where, select: { title: true } })
          : await prisma.longread.findFirst({ where, select: { title: true } });
  if (!found) throw new BadRequestException('The object is not found in the library');
  return found.title;
}
