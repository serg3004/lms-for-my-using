import type { PrismaService } from '../../database/prisma.service.js';
import { visibleFolderIds, type FolderActor } from './checklist-folder-tree.js';

/**
 * "Used" means at least one ChecklistInstance exists for a checklist that has an item
 * referencing this scale -- assignment is the moment a checklist's items (and, transitively,
 * their scale references) get captured into an immutable templateSnapshot. This is a
 * deliberately conservative proxy: it also blocks edits for a scale whose referencing item was
 * later removed from a checklist that still has old instances, which is the safe direction to
 * err in (a false "used" only costs the caller an archive+recreate, never risks corrupting a
 * snapshot already taken).
 */
export function countUsingChecklists(prisma: PrismaService, scaleId: string, organizationId: string) {
  return prisma.checklist.count({
    where: { organizationId, items: { some: { scaleId } }, instances: { some: { organizationId } } },
  });
}

/** Same "used" definition as `countUsingChecklists`, answered for many scales in one query. */
export async function findUsedScaleIds(prisma: PrismaService, organizationId: string, scaleIds: string[]) {
  if (scaleIds.length === 0) return new Set<string>();
  const items = await prisma.checklistItem.findMany({
    where: { organizationId, scaleId: { in: scaleIds }, checklist: { instances: { some: { organizationId } } } },
    select: { scaleId: true },
    distinct: ['scaleId'],
  });
  return new Set(items.flatMap((item) => (item.scaleId ? [item.scaleId] : [])));
}

/** PR 404: batch metadata; checklist names respect the same folder visibility as the library. */
export async function withLibraryMetadata<T extends { id: string; createdBy: string | null }>(prisma: PrismaService, scales: T[], organizationId: string, actor?: FolderActor) {
  const ids = scales.map((scale) => scale.id), authors = scales.flatMap((scale) => scale.createdBy ? [scale.createdBy] : []);
  const [items, creators, folders] = await Promise.all([
    prisma.checklistItem.findMany({ where: { organizationId, scaleId: { in: ids } }, select: { scaleId: true, checklist: { select: { id: true, title: true, folderId: true, deletedAt: true } } }, distinct: ['scaleId', 'checklistId'] }),
    prisma.user.findMany({ where: { organizationId, id: { in: authors } }, select: { id: true, firstName: true, lastName: true } }),
    actor && !actor.roles.includes('admin') ? prisma.checklistFolder.findMany({ where: { organizationId, deletedAt: null }, select: { id: true, parentId: true, createdBy: true, visibleToStaff: true, accessRoles: true, sharedUserIds: true } }) : [],
  ]);
  const visible = actor ? visibleFolderIds(folders, actor) : new Set<string>();
  return scales.map((scale) => {
    const uses = items.filter((item) => item.scaleId === scale.id);
    const usedByChecklists = uses.filter((item) => actor && !item.checklist.deletedAt && (actor.roles.includes('admin') || item.checklist.folderId === null || visible.has(item.checklist.folderId))).map(({ checklist }) => ({ id: checklist.id, title: checklist.title }));
    return { ...scale, creator: creators.find((user) => user.id === scale.createdBy) ?? null, usageCount: uses.length, usedByChecklists };
  });
}
