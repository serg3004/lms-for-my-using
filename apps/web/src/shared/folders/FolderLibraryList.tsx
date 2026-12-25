import type { DragEvent, ReactNode } from 'react';
import type { TFunction } from 'i18next';

import { DataTable, type Column, type DataTableSort } from '../ui.js';
import { FolderMenu } from './FolderLibraryParts.js';
import { FolderBulkDelete, FolderBulkMove } from './FolderBulkActions.js';
import { FolderGlyph } from './FolderTree.js';
import type { FolderLibraryAdapter, LibraryFolderLike, LibraryRow, Selectable } from './folderLibraryTypes.js';
import { rowTitle } from './folderLibraryBulk.js';
import type { FolderLibrary } from './useFolderLibrary.js';

type FolderListOptions<Item extends Selectable, Folder extends LibraryFolderLike> = {
  label: string;
  emptyMessage: string;
  /** Columns of an item row; the name cell and the `actions` cell of a folder row are added here. */
  columns: Column<Item>[];
  /** The column that holds the name: a folder row shows its name and what is inside there. */
  nameColumnKey: string;
  folderContents: (folder: Folder) => string;
  /** Stage 28.3: a folder row that keeps its name and what is inside on one line, as in the reference («Онбординг 4 элемента · Папка»). */
  folderRowContents?: (folder: Folder) => string;
  selectAllLabel: string;
  itemRowLabel: (item: Item) => string;
  /** Stage 27: `cards` shows folders as tiles and items as the cards of `renderCard`, as in the reference. */
  view?: 'table' | 'cards';
  renderCard?: (item: Item, move?: () => void) => ReactNode;
  /** Whether a card opens the row menu on a right click (the lists with folders only; the test library has no such menu on cards). */
  cardsContextMenu: boolean;
  /** Extra buttons of the selection bar when only items (no folders) are selected; `clear` empties the selection. */
  itemBatchActions?: (items: Item[], clear: () => void) => ReactNode;
  density?: 'dense';
  sort?: DataTableSort;
  onSortChange?: (sort: { key: string; direction: 'ascending' | 'descending' }) => void;
};

type Props<Item extends Selectable, Folder extends LibraryFolderLike> = {
  a: FolderLibraryAdapter<Item, Folder>;
  lib: FolderLibrary<Item, Folder>;
  t: TFunction;
  options: FolderListOptions<Item, Folder>;
};

function folderCell<Item extends Selectable, Folder extends LibraryFolderLike>({ a, t, options }: Props<Item, Folder>, folder: Folder) {
  return <>
    <span className="checklist-library__folder">
      <FolderGlyph color={folder.color} />
      <button className="checklist-library__open" type="button" onClick={() => a.select(folder.id)}
        aria-label={t('admin.checklists.folders.openFolder', { name: folder.name })}>{folder.name}</button>
    </span>
    <div className="admin-form__hint">{options.folderContents(folder)}</div>
  </>;
}

function Cards<Item extends Selectable, Folder extends LibraryFolderLike>(props: Props<Item, Folder>) {
  const { a, lib, t, options } = props;
  const interactive = a.ready && !lib.busy;
  const trigger = (row: LibraryRow<Item, Folder>) => options.cardsContextMenu ? lib.rowTrigger(row) : {};
  return (
    <div aria-label={options.label} className="lib-cards" role="list">
      {lib.rows.length === 0 ? <p className="lib-cards__empty">{options.emptyMessage}</p> : lib.rows.map((row) => row.kind === 'folder' ? (
        <div className="lib-folder" key={lib.keyOf(row)} role="listitem" {...trigger(row)} {...(interactive ? a.drag.drop(row.item.id, lib.drop) : {})}>
          <FolderGlyph color={row.item.color} />
          <span className="lib-folder__text">
            <button className="lib-folder__open" type="button" onClick={() => a.select(row.item.id)}
              aria-label={t('admin.checklists.folders.openFolder', { name: row.item.name })}>{row.item.name}</button>
            <span className="lib-folder__meta">{options.folderContents(row.item)}</span>
          </span>
          {a.ready ? <FolderMenu a={a} lib={lib} t={t} row={row} /> : null}
        </div>
      ) : (
        <div className="lib-cards__item" key={lib.keyOf(row)} role="listitem" {...trigger(row)}
          {...(interactive && a.movable(row.item) ? { draggable: true, onDragStart: (event: DragEvent) => a.drag.start(event, row.item.id) } : {})}>
          {options.renderCard?.(row.item, interactive && a.movable(row.item) ? () => lib.setMove([row]) : undefined)}
        </div>
      ))}
    </div>
  );
}

function Table<Item extends Selectable, Folder extends LibraryFolderLike>(props: Props<Item, Folder>) {
  const { a, lib, t, options } = props;
  type Row = LibraryRow<Item, Folder>;
  const columns = options.columns.map((column): Column<Row> => ({
    ...column,
    render: (row) => {
      if (row.kind === 'item') return column.render(row.item);
      if (column.key === options.nameColumnKey) return folderCell(props, row.item);
      return column.key === 'actions' ? <FolderMenu a={a} lib={lib} t={t} row={row} /> : null;
    },
  }));
  return (
    <DataTable density={options.density} label={options.label} columns={columns} rows={lib.rows} keyExtractor={lib.keyOf}
      sort={options.sort} onSortChange={options.onSortChange}
      emptyMessage={options.emptyMessage}
      responsiveDetails={{
        label: t('courses.details'),
        expandLabel: (row) => `${t('courses.details')}: ${rowTitle(a, row)}`,
        collapseLabel: (row) => `${t('courses.details')}: ${rowTitle(a, row)}`,
      }}
      rowProps={lib.rowProps}
      fullRow={options.folderRowContents ? (row) => row.kind === 'folder' ? (
        <div className="lr-frow" onClick={(event) => { if (!(event.target as HTMLElement).closest('button, [role^="menuitem"]')) a.select(row.item.id); }}>
          <FolderGlyph color={row.item.color} />
          <button className="checklist-library__open" type="button" onClick={() => a.select(row.item.id)}>{row.item.name}</button>
          <small className="lr-fmeta">{options.folderRowContents?.(row.item)}</small>
          <span className="lr-sp" />
          {a.ready ? <FolderMenu a={a} lib={lib} t={t} row={row} /> : null}
        </div>
      ) : undefined : undefined}
      selection={a.ready ? {
        isRowSelectable: options.folderRowContents ? (row) => row.kind !== 'folder' : undefined,
        selectedKeys: lib.selectedKeys,
        onChange: lib.setSelection,
        selectedLabel: (count) => t('common.selectedCount', { count }),
        selectAllLabel: options.selectAllLabel,
        rowLabel: (row) => row.kind === 'folder' ? t('admin.checklists.bulk.selectFolderRow', { name: row.item.name }) : options.itemRowLabel(row.item),
      } : undefined}
      batchActions={a.ready ? (selected) => <>
        <FolderBulkMove busy={lib.busy || !selected.some((row) => row.kind === 'folder' || a.movable(row.item))} onClick={() => lib.setMove(selected)} t={t} />
        {(a.canDeleteItems || selected.every((row) => row.kind === 'folder')) && <FolderBulkDelete busy={lib.busy} onClick={() => void lib.previewDelete(selected)} t={t} />}
        {options.itemBatchActions && selected.every((row) => row.kind === 'item') && options.itemBatchActions(selected.map((row) => row.item as Item), lib.clearSelection)}
      </> : undefined}
    />
  );
}

/** The folder rows and items of a library, as a table or as cards. */
export function FolderList<Item extends Selectable, Folder extends LibraryFolderLike>(props: Props<Item, Folder>) {
  return props.options.view === 'cards' && props.options.renderCard ? <Cards {...props} /> : <Table {...props} />;
}
