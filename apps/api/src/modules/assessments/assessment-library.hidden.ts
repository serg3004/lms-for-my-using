import { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service.js';
import { ObjectAccessService } from '../object-access/public.js';
import { hiddenFolderIds } from './assessment-folder-access.js';

export type HiddenFromLibrary = { folders: readonly string[]; ids: readonly string[] };

export async function hiddenFromLibrary(prisma: PrismaService, organizationId: string, actor: { id: string; roles: readonly string[] }): Promise<HiddenFromLibrary> {
  const person = { id: actor.id, organizationId, roles: [...actor.roles] };
  const [folders, ids] = await Promise.all([
    hiddenFolderIds(prisma, organizationId, actor),
    new ObjectAccessService(prisma).hiddenIds(person, 'assessment'),
  ]);
  return { folders, ids: [...ids] };
}

/** PR 576: the tests of closed folders; plan 28.19: the narrowed tests, so the total does not count them either. */
export function hiddenFilters({ folders, ids }: HiddenFromLibrary): Prisma.Sql[] {
  return [
    ...(folders.length > 0 ? [Prisma.sql`(a.folder_id IS NULL OR a.folder_id <> ALL(${[...folders]}::uuid[]))`] : []),
    ...(ids.length > 0 ? [Prisma.sql`a.id <> ALL(${[...ids]}::uuid[])`] : []),
  ];
}
