import type { PrismaService } from '../../database/prisma.service.js';
import { itemAuthorsAndAssignments, refTitles } from './project-item-lookups.js';

type ItemRow = { id: string; projectId: string; parentId: string | null; kind: string; title: string; refType: string | null; refId: string | null; url: string | null; color: string | null; createdById: string | null; updatedAt: Date; deletedAt: Date | null };

/** The records as the table of a project shows them: current titles, favorites, authors and assignments. */
export async function shapeItems(prisma: PrismaService, actor: { id: string; organizationId: string }, rows: ItemRow[], extra: Map<string, { projectName: string }> = new Map()) {
  const titles = await refTitles(prisma, actor.organizationId, rows);
  const favorites = rows.length ? await prisma.materialProjectFavorite.findMany({ where: { userId: actor.id, itemId: { in: rows.map((row) => row.id) } }, select: { itemId: true } }) : [];
  const starred = new Set(favorites.map((row) => row.itemId));
  const { authorName, assignedTo } = await itemAuthorsAndAssignments(prisma, actor.organizationId, rows);
  return rows.map((row) => ({
    id: row.id, projectId: row.projectId, projectName: extra.get(row.projectId)?.projectName ?? null, parentId: row.parentId, kind: row.kind,
    // The record shows the current title of the object it points at, so a renamed course is renamed here too.
    title: row.refType && row.refId ? (titles.get(`${row.refType}:${row.refId}`) ?? row.title) : row.title,
    refType: row.refType, refId: row.refId, missing: Boolean(row.refType && row.refId && !titles.has(`${row.refType}:${row.refId}`)),
    url: row.url, color: row.color, updatedAt: row.updatedAt, deletedAt: row.deletedAt, favorite: starred.has(row.id),
    author: row.createdById ? (authorName.get(row.createdById) ?? null) : null, authorId: row.createdById,
    assignments: row.refType === 'course' && row.refId ? (assignedTo.get(row.refId) ?? 0) : null,
  }));
}
