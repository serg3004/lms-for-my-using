import { useMemo, type ReactNode, type Ref } from 'react';
import type { TFunction } from 'i18next';

import { bulkLibraryFolders, getLibraryFolderImpact, saveLibraryFolder, searchLibraryFolderShareCandidates, type LibraryFolder, type LibraryFolderScope } from '../api/libraryFolders.js';
import { Button, PageState, type Column } from '../ui.js';
import { FolderBreadcrumbs } from './FolderTree.js';
import { folderDrag } from './folderDrag.js';
import { folderPath } from './folderTree.js';
import { FolderList } from './FolderLibraryList.js';
import { FolderContextMenu, FolderLibraryDialogs, FolderNotices } from './FolderLibraryParts.js';
import type { FolderLibraryAdapter, Selectable } from './folderLibraryTypes.js';
import { useFolderLibrary, type FolderLibraryActions } from './useFolderLibrary.js';
import type { LibraryFolders } from './useLibraryFolders.js';

export type { FolderLibraryActions };

/** PR 576: roles a folder of each section can be opened to instead of all employees. */
const FOLDER_ROLE_OPTIONS: Record<LibraryFolderScope, readonly string[]> = {
  course: ['manager', 'instructor'],
  assignment: ['manager', 'instructor'],
  material: ['instructor'],
  longread: ['instructor'],
  lesson: ['instructor'],
};

/** The folder tree of a section, described for the shared library (its API, texts and rules). */
function libraryAdapter<Item extends Selectable>(
  library: LibraryFolders, folders: LibraryFolder[], itemTitle: (item: Item) => string, afterChange: () => void, t: TFunction,
): FolderLibraryAdapter<Item, LibraryFolder> {
  const scope = library.scope;
  return {
    itemKey: 'item', scopeKey: scope, folders, folderId: library.id, ready: Boolean(library.data), rootLabel: t(`libraryFolders.${scope}.root`),
    select: library.select, reload: () => library.reload(), afterChange,
    bulk: (kind, ids, operation) => bulkLibraryFolders(scope, kind, ids, operation),
    impact: getLibraryFolderImpact,
    save: (id, input) => saveLibraryFolder(scope, id, input),
    shareSearch: (term) => searchLibraryFolderShareCandidates(scope, term),
    roleOptions: FOLDER_ROLE_OPTIONS[scope],
    itemTitle, movable: () => true, canDeleteItems: false,
    drag: folderDrag(`application/x-lms-library-${scope}`),
    reasonKey: (reason) => `admin.checklists.bulk.reason.${reason}`,
    text: { settings: 'libraryFolders.settings', forbidden: 'libraryFolders.forbidden', deleteFolders: 'libraryFolders.deleteFolders', unfile: `libraryFolders.${scope}.unfile` },
  };
}

/**
 * PR 581: the list of a section (courses, assignments) with folders, the same as the checklist and test libraries:
 * folder tree and breadcrumbs, folder rows above the items, the row menu (right button, menu key, long press),
 * drag onto a folder, selection with "move" and "delete", and the folder dialog with a colour. The section gives
 * the items already filtered by the open folder and its own columns; this component owns everything about folders.
 * Items are moved between folders but never deleted from here. Stage 28.29.2: the logic is shared with the test library.
 */
export function FolderLibraryTable<Item extends Selectable>({ actionsRef, library, items, columns, itemTitle, showFolders, afterChange, toolbar, footer, emptyMessage, label, itemBatchActions, view = 'table', renderCard, plainFolders, t }: {
  actionsRef?: Ref<FolderLibraryActions>;
  library: LibraryFolders;
  items: Item[];
  /** Columns of an item row; the `actions` column of a folder row is added here. */
  columns: Column<Item>[];
  itemTitle: (item: Item) => string;
  /** False while the list is searched: folder rows then stay out of the way. */
  showFolders: boolean;
  /** Called after an item was moved, so the section reloads its own list. */
  afterChange: () => void;
  toolbar?: ReactNode;
  footer?: ReactNode;
  emptyMessage: string;
  label: string;
  /** Stage 27.10: extra buttons of the selection bar when only items (no folders) are selected; `clear` empties the selection. */
  itemBatchActions?: (items: Item[], clear: () => void) => ReactNode;
  /** Stage 27: `cards` shows folders as tiles and items as the cards of `renderCard`, as in the reference. */
  view?: 'table' | 'cards';
  renderCard?: (item: Item, move?: () => void) => ReactNode;
  /** Stage 28.3: the reference shows no path at the top level and says «N элементов» on a folder. */
  plainFolders?: boolean;
  t: TFunction;
}) {
  const scope = library.scope;
  const folders = useMemo(() => library.data?.folders ?? [], [library.data]);
  const adapter = libraryAdapter(library, folders, itemTitle, afterChange, t);
  const lib = useFolderLibrary(adapter, items, showFolders, { actionsRef, plain: plainFolders ? { colors: scope !== 'material', moveNote: scope === 'material' ? (count) => t('learn.materialsCount', { count }) : undefined } : undefined }, t);

  return <div className="checklist-library">
    {library.status === 'loading' && <PageState variant="loading" message={t('libraryFolders.loading')} />}
    {library.status === 'error' && <>
      <PageState variant="error" message={t('libraryFolders.loadError')} />
      <Button variant="secondary" type="button" onClick={() => void library.reload()}>{t('libraryFolders.retry')}</Button>
    </>}
    {library.stale && <p role="status">{t('admin.checklists.folders.staleFolder')}</p>}
    {library.data && !(plainFolders && !library.id) && <>
      <FolderBreadcrumbs folders={folderPath(folders, library.id)} label={t('admin.checklists.folders.crumbs')} rootLabel={adapter.rootLabel} onSelect={library.select} dropProps={(id) => adapter.drag.drop(id, lib.drop)} />
    </>}
    <FolderNotices lib={lib} t={t} />
    {toolbar}
    <FolderList a={adapter} lib={lib} t={t} options={{
      label, emptyMessage, columns, nameColumnKey: columns[0]?.key ?? '', view, renderCard, itemBatchActions, cardsContextMenu: true,
      folderContents: (folder) => plainFolders ? t('learn.folderItems', { count: folder.childFolderCount + folder.itemCount }) : t(`libraryFolders.${scope}.contents`, { folders: folder.childFolderCount, items: folder.itemCount }),
      folderRowContents: plainFolders ? (folder) => t('learn.folderRow', { count: folder.childFolderCount + folder.itemCount }) : undefined,
      selectAllLabel: t(`libraryFolders.${scope}.selectAll`),
      itemRowLabel: (item) => t(`libraryFolders.${scope}.selectItem`, { title: itemTitle(item) }),
    }} />
    {footer}
    <FolderContextMenu a={adapter} lib={lib} t={t} />
    <FolderLibraryDialogs a={adapter} lib={lib} t={t} />
  </div>;
}
