import type { PrismaService } from '../../database/prisma.service.js';

/** Stage 28.3: the kinds of the library counters (the reference sorts a material by the ending of its file name; a link is a kind of its own). */
export type MaterialType = 'pdf' | 'doc' | 'xls' | 'ppt' | 'img' | 'video' | 'zip' | 'link';
const TYPE_OF_EXTENSION: Record<string, MaterialType> = {
  pdf: 'pdf', doc: 'doc', docx: 'doc', txt: 'doc', rtf: 'doc', odt: 'doc', xls: 'xls', xlsx: 'xls', csv: 'xls', ppt: 'ppt', pptx: 'ppt',
  png: 'img', jpg: 'img', jpeg: 'img', gif: 'img', webp: 'img', svg: 'img', mp4: 'video', mov: 'video', webm: 'video', avi: 'video', mp3: 'video',
  zip: 'zip', rar: 'zip', '7z': 'zip',
};
export function materialTypeOf(material: { kind: string; fileName: string | null }): MaterialType {
  if (material.kind === 'link') return 'link';
  const extension = (material.fileName ?? '').split('.').pop()?.toLowerCase() ?? '';
  return TYPE_OF_EXTENSION[extension] ?? 'doc';
}

/** The counters of the library: materials of each kind and how many are archived (an archived one is counted only there). */
function summarizeMaterials(rows: ReadonlyArray<{ kind: string; fileName: string | null; status: string }>) {
  const types: Record<MaterialType, number> = { pdf: 0, doc: 0, xls: 0, ppt: 0, img: 0, video: 0, zip: 0, link: 0 };
  let archived = 0;
  for (const row of rows) {
    if (row.status === 'archived') archived += 1;
    else types[materialTypeOf(row)] += 1;
  }
  return { total: rows.length - archived, archived, types };
}

/** Leaves out the materials of courses narrowed to other people. */
export const openTo = (hidden: string[]) => (hidden.length > 0 ? { OR: [{ courseId: null }, { courseId: { notIn: hidden } }] } : {});

export async function summarizeLibrary(prisma: PrismaService, organizationId: string, hiddenCourseIds: string[] = []) {
  const rows = await prisma.courseMaterial.findMany({
    where: { organizationId, longreadDocumentId: null, deletedAt: null, ...openTo(hiddenCourseIds) },
    select: { kind: true, fileName: true, status: true },
    take: 10_000,
  });
  return summarizeMaterials(rows);
}

/** The files of a course, its own and the connected ones. A reader never sees those of draft lessons (plan 28.19). */
export function placedInCourse(courseId: string, forReader = false) {
  if (!forReader) return { OR: [{ courseId }, { links: { some: { courseId } } }] };
  const shown = { OR: [{ lessonId: null }, { lesson: { status: { not: 'draft' as const } } }] };
  return { OR: [{ courseId, AND: [shown] }, { links: { some: { courseId, ...shown } } }] };
}
