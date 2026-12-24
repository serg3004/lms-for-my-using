import type { TFunction } from 'i18next';

import { folderAndDescendantIds, folderPath } from './folderTree.js';
import type { BulkKind, BulkOperation, BulkReport, FolderLibraryAdapter, LibraryFolderLike, LibraryRow, Selectable } from './folderLibraryTypes.js';
import { ApiClientError } from '../apiClient.js';

/** The endpoint accepts up to 100 rows per kind per request. */
const BATCH_SIZE = 100;

export type BulkProgress = BulkReport & { deleted: Set<string> };

export const newProgress = (): BulkProgress => ({ done: 0, skipped: 0, details: [], deleted: new Set() });

type Adapter<Item extends Selectable, Folder extends LibraryFolderLike> = FolderLibraryAdapter<Item, Folder>;

export function rowTitle<Item extends Selectable, Folder extends LibraryFolderLike>(a: Adapter<Item, Folder>, row: LibraryRow<Item, Folder>) {
  return row.kind === 'folder' ? row.item.name : a.itemTitle(row.item);
}

export const rowKey = <Item extends Selectable, Folder extends LibraryFolderLike>(a: Adapter<Item, Folder>, row: LibraryRow<Item, Folder>) =>
  `${row.kind === 'folder' ? 'folder' : a.itemKey}:${row.item.id}`;

type BulkContext<Item extends Selectable, Folder extends LibraryFolderLike> = { a: Adapter<Item, Folder>; t: TFunction; progress: BulkProgress };

async function applyBatch<Item extends Selectable, Folder extends LibraryFolderLike>(
  { a, t, progress }: BulkContext<Item, Folder>, kind: BulkKind, batch: LibraryRow<Item, Folder>[], operation: BulkOperation,
) {
  const result = await a.bulk(kind, batch.map((row) => row.item.id), operation);
  const byId = new Map(batch.map((row) => [row.item.id, row]));
  progress.done += result.done;
  progress.skipped += result.skipped;
  for (const entry of result.results) {
    if (entry.result === 'done') {
      if (operation.action === 'delete' && kind === 'folder') folderAndDescendantIds(a.folders, entry.id).forEach((id) => progress.deleted.add(id));
      continue;
    }
    const row = byId.get(entry.id);
    progress.details.push({ key: `${kind}:${entry.id}`, text: `${row ? rowTitle(a, row) : entry.id}: ${t(a.reasonKey(entry.reason))}` });
  }
}

/** Moves or deletes the rows, folders first. A failure stops the loop; what was done so far stays in `progress`. */
export async function applyBulk<Item extends Selectable, Folder extends LibraryFolderLike>(
  ctx: BulkContext<Item, Folder>, picked: LibraryRow<Item, Folder>[], operation: BulkOperation,
) {
  for (const kind of ['folder', 'item'] satisfies BulkKind[]) {
    const targets = picked.filter((row) => row.kind === kind);
    for (let offset = 0; offset < targets.length; offset += BATCH_SIZE) {
      await applyBatch(ctx, kind, targets.slice(offset, offset + BATCH_SIZE), operation);
    }
  }
}

/** The text of the "delete?" window: the folders that go, the items they free and the items that go with them. */
export async function describeDeletion<Item extends Selectable, Folder extends LibraryFolderLike>(
  a: Adapter<Item, Folder>, picked: LibraryRow<Item, Folder>[], t: TFunction,
) {
  const ids = picked.flatMap((row) => row.kind === 'folder' ? [row.item.id] : []);
  const chosen = new Set(ids);
  const top = ids.filter((id) => !folderPath(a.folders, id).slice(0, -1).some(({ id: ancestor }) => chosen.has(ancestor)));
  const impacts = await Promise.all(top.map(a.impact));
  const selectedItems = new Set(picked.filter((row) => row.kind === 'item').map((row) => row.item.id));
  const moved = impacts.flatMap((impact) => impact.movedToRoot).filter(({ id }) => !selectedItems.has(id));
  const titles = moved.slice(0, 10).map(({ title }) => title).join(', ');
  const names = moved.length > 10 ? `${titles} ${t('admin.checklists.bulk.andMore', { count: moved.length - 10 })}` : titles;
  const messages = [
    ids.length > 0 && t(a.text.deleteFolders, { count: impacts.reduce((sum, item) => sum + item.folders, 0) }),
    moved.length > 0 && t(a.text.unfile, { count: moved.length, names }),
    a.text.deleteItems && selectedItems.size > 0 && t(a.text.deleteItems, { count: selectedItems.size }),
  ];
  return messages.filter(Boolean).join(' ');
}

/** The message of a failed folder action. */
export function folderActionError(failure: unknown, forbiddenKey: string, t: TFunction) {
  if (failure instanceof ApiClientError) {
    if (failure.status === 409) return t('admin.checklists.folders.errorDuplicate');
    if (failure.status === 404) return t('admin.checklists.folders.errorGone');
    if (failure.status === 403) return t(forbiddenKey);
    if (failure.status === 400 && /nested/i.test(failure.message)) return t('admin.checklists.folders.errorDepth');
  }
  return t('admin.checklists.folders.errorGeneric');
}
