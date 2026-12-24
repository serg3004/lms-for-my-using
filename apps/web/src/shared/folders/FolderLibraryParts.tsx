import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';

import { ContextMenu } from '../ContextMenu.js';
import { ConfirmDialog, Menu } from '../ui.js';
import { FolderDialog, MoveToFolderDialog } from './FolderDialogs.js';
import type { FolderLibrary } from './useFolderLibrary.js';
import type { FolderLibraryAdapter, LibraryFolderLike, LibraryRow, Selectable } from './folderLibraryTypes.js';
import { canAddSubfolder } from './folderTree.js';

type Props<Item extends Selectable, Folder extends LibraryFolderLike> = {
  a: FolderLibraryAdapter<Item, Folder>;
  lib: FolderLibrary<Item, Folder>;
  t: TFunction;
};

/** The "⋮" menu of a folder row or tile: settings, a new folder inside, move, delete. */
export function FolderMenu<Item extends Selectable, Folder extends LibraryFolderLike>({ a, lib, t, row }: Props<Item, Folder> & { row: LibraryRow<Item, Folder> & { kind: 'folder' } }) {
  const folder = row.item;
  return <Menu align="end" buttonClassName="ds-button ds-button--secondary ds-button--sm"
    label={<><span aria-hidden="true">⋮</span><span className="ui-visually-hidden">{t('admin.checklists.folders.actions', { name: folder.name })}</span></>}>
    <button type="button" role="menuitem" onClick={() => lib.setEdit({ kind: 'edit', folder })}>{t(a.text.settings)}</button>
    <button type="button" role="menuitem" disabled={!canAddSubfolder(a.folders, folder.id)} onClick={() => lib.setEdit({ kind: 'create', parent: folder })}>{t('admin.checklists.contextMenu.newInside')}</button>
    <button type="button" role="menuitem" onClick={() => lib.setMove([row])}>{t('admin.checklists.folders.moveOpen')}</button>
    <button type="button" role="menuitem" onClick={() => void lib.previewDelete([row])}>{t('admin.checklists.folders.delete')}</button>
  </Menu>;
}

/** The content of the right-button menu: one row (open, settings, move, delete) or the whole selection (move, delete). */
function contextMenuContent<Item extends Selectable, Folder extends LibraryFolderLike>({ a, lib, t }: Props<Item, Folder>) {
  const target = lib.menu.state?.target;
  if (!target) return { label: '', items: null as ReactNode };
  const picked = lib.actingRows(target.key);
  const only = picked.length === 1 ? picked[0] : undefined;
  const move = (rows: typeof picked) => () => lib.setMove(rows);
  if (!only) {
    const deletable = a.canDeleteItems || picked.every((row) => row.kind === 'folder');
    return {
      label: t('admin.checklists.contextMenu.selectionLabel', { selected: picked.length }),
      items: <>
        <button type="button" role="menuitem" disabled={!picked.some((row) => row.kind === 'folder' || a.movable(row.item))} onClick={move(picked)}>{t('admin.checklists.contextMenu.moveSelection')}</button>
        {deletable && <button type="button" role="menuitem" onClick={() => void lib.previewDelete(picked)}>{t('admin.checklists.contextMenu.deleteSelection')}</button>}
      </>,
    };
  }
  if (only.kind === 'folder') {
    const folder = only.item;
    return {
      label: t('admin.checklists.contextMenu.rowLabel', { name: folder.name }),
      items: <>
        <button type="button" role="menuitem" onClick={() => a.select(folder.id)}>{t('admin.checklists.folders.open')}</button>
        <button type="button" role="menuitem" onClick={() => lib.setEdit({ kind: 'edit', folder })}>{t(a.text.settings)}</button>
        <button type="button" role="menuitem" disabled={!canAddSubfolder(a.folders, folder.id)} onClick={() => lib.setEdit({ kind: 'create', parent: folder })}>{t('admin.checklists.contextMenu.newInside')}</button>
        <button type="button" role="menuitem" onClick={move([only])}>{t('admin.checklists.folders.moveOpen')}</button>
        <button type="button" role="menuitem" onClick={() => void lib.previewDelete([only])}>{t('admin.checklists.folders.delete')}</button>
      </>,
    };
  }
  return {
    label: t('admin.checklists.contextMenu.rowLabel', { name: a.itemTitle(only.item) }),
    items: <button type="button" role="menuitem" onClick={move([only])}>{t('admin.checklists.folders.moveOpen')}</button>,
  };
}

/** The right-button menu of a row (also the menu key, Shift+F10 and a long press). */
export function FolderContextMenu<Item extends Selectable, Folder extends LibraryFolderLike>(props: Props<Item, Folder>) {
  const content = contextMenuContent(props);
  return <ContextMenu label={content.label} onClose={props.lib.menu.close} state={props.lib.menu.state}>{content.items}</ContextMenu>;
}

/** The error line and the "done / skipped" report above the list. */
export function FolderNotices<Item extends Selectable, Folder extends LibraryFolderLike>({ lib, t }: Pick<Props<Item, Folder>, 'lib' | 't'>) {
  const { error, report } = lib;
  return <>
    {error && <p role="alert">{error}</p>}
    {report && <div role="status" className="ui-state admin-inline-banner">
      <p>{t('admin.checklists.bulk.result', { done: report.done, skipped: report.skipped })}</p>
      {report.details.length > 0 && <ul>{report.details.map((line) => <li key={line.key}>{line.text}</li>)}</ul>}
      <button type="button" className="admin-inline-banner__close" aria-label={t('admin.checklists.close', 'Close')} onClick={lib.closeReport}>×</button>
    </div>}
  </>;
}

/** The folder window (create, rename, colour, who may see it), the "move to" window and the "delete?" question. */
export function FolderLibraryDialogs<Item extends Selectable, Folder extends LibraryFolderLike>({ a, lib, t }: Props<Item, Folder>) {
  const { edit, move, deletion, busy } = lib;
  const parents = move?.map((row) => row.kind === 'folder' ? row.item.parentId : row.item.folderId ?? null) ?? [];
  const everyFolder = deletion?.rows.every((row) => row.kind === 'folder');
  return <>
    <FolderDialog target={edit} onClose={() => lib.setEdit(null)} colors access roleOptions={a.roleOptions} shareSearch={a.shareSearch} rootLabel={a.rootLabel} t={t}
      onSubmit={async ({ name, color, visibleToStaff, accessRoles, sharedUsers }) => {
        if (!edit) return;
        try {
          await a.save(edit.kind === 'edit' ? edit.folder.id : null, {
            name, color, visibleToStaff, accessRoles, sharedUserIds: sharedUsers.map((user) => user.id), ...(edit.kind === 'create' ? { parentId: edit.parent?.id ?? null } : {}),
          });
          await a.reload();
          lib.setEdit(null);
        } catch (failure) { throw new Error(lib.actionError(failure), { cause: failure }); }
      }} />
    <MoveToFolderDialog open={move !== null} count={move?.length ?? 0}
      title={t('admin.checklists.folders.moveOpen')} folders={a.folders}
      currentFolderId={parents.every((id) => id === parents[0]) ? parents[0] ?? null : null}
      excludeFolderIds={move?.flatMap((row) => row.kind === 'folder' ? [row.item.id] : []) ?? []} rootLabel={a.rootLabel} busy={busy}
      onMove={(parentId) => { if (move) void lib.run(move, { action: 'move', parentId }); }} onClose={() => { if (!busy) lib.setMove(null); }} t={t} />
    <ConfirmDialog open={deletion !== null} title={t(a.canDeleteItems && !everyFolder ? 'admin.checklists.folders.delete' : 'admin.checklists.folders.deleteTitle')}
      message={deletion?.message ?? ''} danger busy={busy}
      confirmLabel={t('admin.checklists.folders.delete')} cancelLabel={t('admin.checklists.cancel')}
      onConfirm={() => { if (deletion) void lib.run(deletion.rows, { action: 'delete' }); }} onCancel={() => { if (!busy) lib.setDeletion(null); }} />
  </>;
}
