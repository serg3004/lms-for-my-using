import { useImperativeHandle, useState, type DragEvent, type Ref } from 'react';
import type { TFunction } from 'i18next';

import { useContextMenu } from '../ContextMenu.js';
import { applyBulk, describeDeletion, folderActionError, newProgress, rowKey } from './folderLibraryBulk.js';
import type { FolderDialogTarget } from './FolderDialogs.js';
import type { BulkOperation, BulkReport, FolderLibraryAdapter, LibraryFolderLike, LibraryRow, Selectable } from './folderLibraryTypes.js';
import { canAddSubfolder, childrenByParent, folderPath } from './folderTree.js';

/** What the page header can ask of the library: the "+ Create → Folder" item opens the folder dialog owned here. */
/** What a section can ask of its library from outside: a new folder, the «move» window for items of its own menus. */
export type FolderLibraryActions = { createFolder: () => void; moveItems: (ids: string[]) => void };

/** What the library keeps while it is open: the selection, the windows, the running action and its outcome. */
function useLibraryState<Row, Folder extends LibraryFolderLike>() {
  return {
    selection: useState<{ scope: string; keys: Set<string> } | null>(null),
    edit: useState<FolderDialogTarget<Folder> | null>(null),
    move: useState<Row[] | null>(null),
    deletion: useState<{ rows: Row[]; message: string } | null>(null),
    busy: useState(false),
    error: useState<string | null>(null),
    report: useState<BulkReport | null>(null),
    // The right button, the menu key, Shift+F10 and a long press open the row menu, as in the checklist library.
    menu: useContextMenu<{ key: string }>(),
  };
}

type LibraryState<Row, Folder extends LibraryFolderLike> = ReturnType<typeof useLibraryState<Row, Folder>>;

/** Moving and deleting rows in batches, the question before a delete and the drop of a row onto a folder. */
function useBulkActions<Item extends Selectable, Folder extends LibraryFolderLike>(
  a: FolderLibraryAdapter<Item, Folder>, items: Item[], t: TFunction, state: LibraryState<LibraryRow<Item, Folder>, Folder>,
) {
  type Row = LibraryRow<Item, Folder>;
  const [busy, setBusy] = state.busy;
  const [, setError] = state.error;
  const actionError = (failure: unknown) => folderActionError(failure, a.text.forbidden, t);

  async function run(picked: Row[], operation: BulkOperation) {
    if (busy || picked.length === 0) return;
    setBusy(true);
    setError(null);
    state.report[1](null);
    const progress = newProgress();
    try {
      await applyBulk({ a, t, progress }, picked, operation);
    } catch (failure) {
      setError(actionError(failure));
    } finally {
      if (a.folderId && progress.deleted.has(a.folderId)) {
        const closest = folderPath(a.folders, a.folderId).reverse().find((folder) => !progress.deleted.has(folder.id));
        a.select(closest?.id ?? null, true);
      }
      if (progress.done || progress.skipped) state.report[1](progress);
      state.selection[1](null);
      state.move[1](null);
      state.deletion[1](null);
      try {
        if (progress.done || !progress.skipped) a.afterChange();
        await a.reload();
      } catch (failure) { setError(actionError(failure)); }
      setBusy(false);
    }
  }

  async function previewDelete(picked: Row[]) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      state.deletion[1]({ rows: picked, message: await describeDeletion(a, picked, t) });
    } catch (failure) { setError(actionError(failure)); }
    finally { setBusy(false); }
  }

  function drop(id: string, parentId: string | null) {
    const item = items.find((candidate) => candidate.id === id && a.movable(candidate));
    if (item && (item.folderId ?? null) !== parentId) void run([{ kind: 'item', item }], { action: 'move', parentId });
  }

  return { run, previewDelete, drop, actionError };
}

/**
 * Stage 28.29.2: everything the folder libraries (courses, assignments, materials, longreads, tests) share. The selection,
 * the row menu, moving and deleting rows in batches, the report of what was skipped and the drag onto a folder live
 * here once; each section describes its API, texts and rules in a `FolderLibraryAdapter`.
 */
export function useFolderLibrary<Item extends Selectable, Folder extends LibraryFolderLike>(
  a: FolderLibraryAdapter<Item, Folder>, items: Item[], showFolders: boolean, extras: { actionsRef?: Ref<FolderLibraryActions>; plain?: { moveNote?: (count: number) => string | null; colors?: boolean } }, t: TFunction,
) {
  type Row = LibraryRow<Item, Folder>;
  const { actionsRef, plain } = extras;
  const state = useLibraryState<Row, Folder>();
  const actions = useBulkActions(a, items, t, state);
  const [selection, setSelection] = state.selection;
  const [busy] = state.busy;
  const [, setEdit] = state.edit;
  const { folders, folderId } = a;
  const active = folders.find((folder) => folder.id === folderId) ?? null;
  useImperativeHandle(actionsRef, () => ({
    createFolder: () => { if (a.ready && !busy && canAddSubfolder(folders, folderId)) setEdit({ kind: 'create', parent: active }); },
    moveItems: (ids) => {
      const picked = items.filter((item) => ids.includes(item.id) && a.movable(item));
      if (a.ready && !busy && picked.length > 0) state.move[1](picked.map((item): Row => ({ kind: 'item', item })));
    },
  }), [a, busy, folders, folderId, active, setEdit, items, state.move]);

  const rows: Row[] = [
    ...(showFolders ? (childrenByParent(folders, plain !== undefined).get(folderId) ?? []).map((item): Row => ({ kind: 'folder', item })) : []),
    ...items.map((item): Row => ({ kind: 'item', item })),
  ];
  const keyOf = (row: Row) => rowKey(a, row);
  const selectedKeys = selection?.scope === a.scopeKey ? selection.keys : new Set<string>();
  const rowsByKey = new Map(rows.map((row) => [keyOf(row), row]));
  /** A row outside the selection acts alone; a row inside it acts on the whole selection (as in file managers). */
  const actingRows = (key: string): Row[] => (selectedKeys.has(key) ? [...selectedKeys] : [key]).flatMap((id) => rowsByKey.get(id) ?? []);

  /** The menu props of a row; a row that cannot be moved has none. */
  function rowTrigger(row: Row) {
    if (!a.ready || busy || (row.kind === 'item' && !a.movable(row.item))) return {};
    const key = keyOf(row);
    return {
      ...state.menu.triggerProps({ key }, () => { if (!selectedKeys.has(key)) setSelection({ scope: a.scopeKey, keys: new Set([key]) }); }),
      tabIndex: 0,
      'data-row-key': key,
    };
  }

  /** Props of a table row: the menu, the drop target of a folder, the drag handle of an item. */
  function rowProps(row: Row) {
    if (!a.ready || busy) return {};
    const trigger = rowTrigger(row);
    if (row.kind === 'folder') return { ...trigger, ...a.drag.drop(row.item.id, actions.drop) };
    return a.movable(row.item) ? { ...trigger, draggable: true, onDragStart: (event: DragEvent) => a.drag.start(event, row.item.id) } : trigger;
  }

  return {
    ...actions, plain, rows, keyOf, selectedKeys, actingRows, rowTrigger, rowProps, busy, menu: state.menu,
    error: state.error[0], report: state.report[0], edit: state.edit[0], move: state.move[0], deletion: state.deletion[0],
    setSelection: (keys: Set<string>) => setSelection({ scope: a.scopeKey, keys }),
    clearSelection: () => setSelection(null),
    setEdit, setMove: state.move[1], setDeletion: state.deletion[1], closeReport: () => state.report[1](null),
  };
}

export type FolderLibrary<Item extends Selectable, Folder extends LibraryFolderLike> = ReturnType<typeof useFolderLibrary<Item, Folder>>;
