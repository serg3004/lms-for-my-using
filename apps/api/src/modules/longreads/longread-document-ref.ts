import type { Prisma } from '@prisma/client';

/**
 * PR 547: a longread document is reached either through a lesson of a course (the old routes) or through the longread
 * itself (the new routes). A bare string is a lesson id, so every existing caller keeps working unchanged.
 */
export type DocRef = string | { lessonId: string } | { longreadId: string };

export const refLessonId = (ref: DocRef): string | null => (typeof ref === 'string' ? ref : 'lessonId' in ref ? ref.lessonId : null);
export const refKey = (ref: DocRef): string => (typeof ref === 'string' ? ref : 'lessonId' in ref ? ref.lessonId : `longread:${ref.longreadId}`);

/**
 * Which document a reference means. By lesson: the document the lesson was created with, or the one its placement
 * points at (a longread used in a second course has its own lesson there but one shared document).
 */
export function documentWhere(ref: DocRef, organizationId: string): Prisma.LongreadDocumentWhereInput {
  if (typeof ref !== 'string' && 'longreadId' in ref) return { organizationId, longreadId: ref.longreadId, longread: { deletedAt: null } };
  const lessonId = refLessonId(ref)!;
  return {
    organizationId,
    OR: [
      { lessonId, lesson: { deletedAt: null } },
      { longread: { deletedAt: null, placements: { some: { lessonId, deletedAt: null } } } },
    ],
  };
}

type Db = Pick<Prisma.TransactionClient, 'longreadPlacement'>;

/**
 * The lessons that show a document in courses, the one a request came through first. The first of them is the "anchor":
 * files, exercises and publishing of exercise questions still hang on a lesson until the later PRs move them.
 */
export async function placementLessons(db: Db, organizationId: string, documentId: string, preferred?: string | null) {
  const rows = await db.longreadPlacement.findMany({
    where: { organizationId, deletedAt: null, longread: { document: { id: documentId } }, lesson: { deletedAt: null } },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    select: { lessonId: true, courseId: true },
  });
  return preferred ? [...rows.filter((row) => row.lessonId === preferred), ...rows.filter((row) => row.lessonId !== preferred)] : rows;
}
