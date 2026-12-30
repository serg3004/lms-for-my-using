import { plainText } from '@lms/shared/rich-text';
import type { DragEvent, KeyboardEvent, ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { Badge, Button, DataTable, Menu, type BadgeVariant, type Column, type DataTableSort } from '../../shared/ui.js';
import type { ChecklistFolder, ChecklistScoringMode, ChecklistStatus, ChecklistSummary } from '../../shared/api/types.js';
import { folderAssignmentTotal, folderDirectCounts, folderPathLabel } from './folders.js';
import { formatDate } from '../../shared/formatDate.js';
import { ChecklistAccessBadge } from '../../shared/checklistAccess.js';
import { checklistStatusAction } from './domain.js';
import { ContextMenu, useContextMenu } from '../../shared/ContextMenu.js';
import { FolderGlyph } from '../../shared/folders/FolderTree.js';
import { folderDrag } from '../../shared/folders/folderDrag.js';
import { LibraryItemCard } from '../../shared/libraryCards/LibraryItemCard.js';
import type { CoverLook } from '../../shared/libraryCards/useObjectCovers.js';
import { ChecklistCover } from '../../shared/ChecklistCover.js';

const sheetDrag = folderDrag('application/x-lms-checklist');

const STATUS_BADGE_VARIANT: Record<ChecklistStatus, BadgeVariant> = {
  draft: 'draft',
  published: 'published',
  archived: 'neutral',
};

/** PR 393: author's full name; a deleted or unnamed author reads as an em dash. */
export function creatorName(checklist: { creator?: { id?: string; firstName: string; lastName: string } | null }): string {
  const name = [checklist.creator?.firstName, checklist.creator?.lastName].filter(Boolean).join(' ').trim();
  return name || '—';
}

/**
 * PR 411: the blank space under the list also opens the "create" menu. The padding widens the hit area and the equal negative
 * margin keeps the page layout exactly as it was; later content paints over the padding, so it keeps its own clicks.
 */
const EMPTY_AREA_STYLE = { paddingBottom: 'min(40vh, 320px)', marginBottom: 'calc(-1 * min(40vh, 320px))' } as const;

/** PR 408: one row of the library: a folder of the open folder, or a checklist. Folders always come first. */
export type LibraryRow = { kind: 'folder'; key: string; folder: ChecklistFolder } | { kind: 'sheet'; key: string; checklist: ChecklistSummary };

export function ChecklistTable({ rows, statusLabels, scoringModeLabels, onStatusChange, onEdit, onCopy, onDelete, folders, onMove, selectedKeys, onSelectionChange, batchActions,
  childFolders, allSheets, showFolderPath, onOpenFolder, onRenameFolder, onMoveFolder, onDeleteFolder, onMoveSelection, onDeleteSelection, onCreateFolder, onCreateChecklist, onDropToFolder, canCreateFolder = true,
  emptyMessage, sort, onSortChange, extraMenuItems, view = 'table', cover, onCover, t }: {
  rows: ChecklistSummary[];
  statusLabels: Record<ChecklistStatus, string>;
  scoringModeLabels: Record<ChecklistScoringMode, string>;
  onStatusChange: (checklist: ChecklistSummary, status: ChecklistStatus) => void | Promise<void>;
  onEdit: (checklist: ChecklistSummary) => void;
  onCopy: (checklist: ChecklistSummary) => void | Promise<void>;
  onDelete: (checklist: ChecklistSummary) => void;
  // PR 396: with folders the table shows the folder path and the row menu offers "Move to folder".
  folders?: ChecklistFolder[];
  onMove?: (checklist: ChecklistSummary) => void;
  // PR 394/410: row selection (folders and checklists) with a batch-actions bar; omitted -> the table has no checkboxes.
  selectedKeys?: ReadonlySet<string>;
  onSelectionChange?: (selectedKeys: Set<string>) => void;
  /** PR 410: folders are selectable too; the bar gets the selected checklists and folders separately. */
  batchActions?: (selected: { sheets: ChecklistSummary[]; folders: ChecklistFolder[] }) => ReactNode;
  // PR 408: the subfolders of the open folder are shown above the checklists; `allSheets` feeds their counters.
  childFolders?: ChecklistFolder[];
  allSheets?: ChecklistSummary[];
  /** Search mode: a flat list across the library with the "Folder" (path) column. */
  showFolderPath?: boolean;
  onOpenFolder?: (folder: ChecklistFolder) => void;
  onRenameFolder?: (folder: ChecklistFolder) => void;
  onMoveFolder?: (folder: ChecklistFolder) => void;
  onDeleteFolder?: (folder: ChecklistFolder) => void;
  /** PR 411: the context menu of a selection of several rows, and of the empty area of the list. */
  onMoveSelection?: (selection: { sheets: ChecklistSummary[]; folders: ChecklistFolder[] }) => void;
  onDeleteSelection?: (selection: { sheets: ChecklistSummary[]; folders: ChecklistFolder[] }) => void;
  onCreateFolder?: () => void;
  /** PR 580: a checklist row dragged onto a folder row moves the checklist into that folder. */
  onDropToFolder?: (checklist: ChecklistSummary, folderId: string) => void;
  onCreateChecklist?: () => void;
  canCreateFolder?: boolean;
  /** Stage 27.15: more entries of the row menu of a checklist («Доступ…», «Обсуждение», «История изменений»). */
  extraMenuItems?: (checklist: ChecklistSummary) => ReactNode;
  /** Stage 27.16: `cards` shows folders as tiles and checklists as cards with a cover; `cover` is the colour and icon of a card. */
  view?: 'table' | 'cards';
  cover?: (checklist: ChecklistSummary) => CoverLook;
  onCover?: (checklist: ChecklistSummary) => void;
  emptyMessage?: string;
  sort?: DataTableSort;
  onSortChange?: (sort: DataTableSort) => void;
  t: TFunction;
}) {
  const libraryRows: LibraryRow[] = [
    ...(childFolders ?? []).map((folder): LibraryRow => ({ kind: 'folder', key: `folder:${folder.id}`, folder })),
    ...rows.map((checklist): LibraryRow => ({ kind: 'sheet', key: checklist.id, checklist })),
  ];
  const sheetsForCounts = allSheets ?? rows;
  // PR 411: right button / menu key / Shift+F10 / long press open the row menu; F2 and Delete act on the row without opening it.
  const menu = useContextMenu<{ kind: 'row'; key: string } | { kind: 'empty' }>();
  const rowsByKey = new Map(libraryRows.map((row) => [row.key, row]));
  /** A row outside the selection acts alone; a row inside it acts on the whole selection (as in file managers). */
  function actingRows(key: string): LibraryRow[] {
    const keys = selectedKeys?.has(key) ? [...selectedKeys] : [key];
    return keys.flatMap((id) => rowsByKey.get(id) ?? []);
  }
  function splitRows(picked: LibraryRow[]) {
    return {
      sheets: picked.flatMap((row) => (row.kind === 'sheet' ? [row.checklist] : [])),
      folders: picked.flatMap((row) => (row.kind === 'folder' ? [row.folder] : [])),
    };
  }
  function deleteRows(picked: LibraryRow[]) {
    const only = picked.length === 1 ? picked[0] : undefined;
    if (only?.kind === 'folder') { if (only.folder.canManage) onDeleteFolder?.(only.folder); }
    else if (only) onDelete(only.checklist);
    else if (picked.length > 1) onDeleteSelection?.(splitRows(picked));
  }
  function rowProps(row: LibraryRow) {
    const trigger = menu.triggerProps({ kind: 'row', key: row.key }, () => {
      if (selectedKeys && onSelectionChange && !selectedKeys.has(row.key)) onSelectionChange(new Set([row.key]));
    });
    const dragProps = !onDropToFolder ? {}
      : row.kind === 'sheet' ? { draggable: true, onDragStart: (event: DragEvent) => sheetDrag.start(event, row.checklist.id) }
        : sheetDrag.drop(row.folder.id, (id, folderId) => { const sheet = rows.find((candidate) => candidate.id === id); if (sheet && folderId) onDropToFolder(sheet, folderId); });
    return {
      ...trigger,
      ...dragProps,
      tabIndex: 0,
      'data-row-key': row.key,
      onKeyDown(event: KeyboardEvent<HTMLTableRowElement>) {
        trigger.onKeyDown(event);
        if (event.defaultPrevented) return;
        const target = event.target as HTMLElement;
        // Only the row itself or its selection box: keys typed in a button or a field keep their own meaning.
        if (target !== event.currentTarget && !(target instanceof HTMLInputElement && target.type === 'checkbox')) return;
        const picked = actingRows(row.key);
        if (event.key === 'F2') {
          const only = picked.length === 1 ? picked[0] : undefined;
          if (only?.kind === 'folder' && only.folder.canManage && onRenameFolder) { event.preventDefault(); onRenameFolder(only.folder); }
        } else if (event.key === 'Delete') {
          event.preventDefault();
          deleteRows(picked);
        }
      },
    };
  }
  function contextMenuContent() {
    const target = menu.state?.target;
    if (!target) return { label: '', items: null };
    if (target.kind === 'empty') {
      return {
        label: t('admin.checklists.contextMenu.emptyLabel', 'Library actions'),
        items: (
          <>
            <button disabled={!canCreateFolder} onClick={() => onCreateFolder?.()} role="menuitem" type="button">{t('admin.checklists.createMenu.folder', 'Folder…')}</button>
            <button onClick={() => onCreateChecklist?.()} role="menuitem" type="button">{t('admin.checklists.createMenu.checklist', 'Checklist')}</button>
          </>
        ),
      };
    }
    const picked = actingRows(target.key);
    const only = picked.length === 1 ? picked[0] : undefined;
    if (!only) {
      const selection = splitRows(picked);
      return {
        label: t('admin.checklists.contextMenu.selectionLabel', 'Actions on the selection ({{selected}})', { selected: picked.length }),
        items: (
          <>
            {onMoveSelection && <button onClick={() => onMoveSelection(selection)} role="menuitem" type="button">{t('admin.checklists.contextMenu.moveSelection', 'Move the selection to a folder…')}</button>}
            {onDeleteSelection && <button onClick={() => onDeleteSelection(selection)} role="menuitem" type="button">{t('admin.checklists.contextMenu.deleteSelection', 'Delete the selection…')}</button>}
          </>
        ),
      };
    }
    if (only.kind === 'folder') {
      const folder = only.folder;
      return {
        label: t('admin.checklists.contextMenu.rowLabel', 'Actions: {{name}}', { name: folder.name }),
        items: (
          <>
            <button onClick={() => onOpenFolder?.(folder)} role="menuitem" type="button">{t('admin.checklists.folders.open', 'Open')}</button>
            {folder.canManage && <button onClick={() => onRenameFolder?.(folder)} role="menuitem" type="button">{t('admin.checklists.folders.renameFolder', 'Rename folder')}</button>}
            {folder.canManage && onMoveFolder && <button onClick={() => onMoveFolder(folder)} role="menuitem" type="button">{t('admin.checklists.folders.moveOpen', 'Move to folder…')}</button>}
            {folder.canManage && <button onClick={() => onDeleteFolder?.(folder)} role="menuitem" type="button">{t('admin.checklists.folders.delete', 'Delete')}</button>}
          </>
        ),
      };
    }
    const checklist = only.checklist;
    return {
      label: t('admin.checklists.contextMenu.rowLabel', 'Actions: {{name}}', { name: plainText(checklist.title) }),
      items: (
        <>
          <button onClick={() => onEdit(checklist)} role="menuitem" type="button">{t('admin.checklists.edit', 'Edit')}</button>
          <button onClick={() => void onCopy(checklist)} role="menuitem" type="button">{t('admin.checklists.copy', 'Copy')}</button>
          {checklist.status !== 'archived' && <button onClick={() => void onStatusChange(checklist, 'archived')} role="menuitem" type="button">{t('admin.checklists.action.archive', 'Archive')}</button>}
          {onMove && <button onClick={() => onMove(checklist)} role="menuitem" type="button">{t('admin.checklists.folders.moveOpen', 'Move to folder…')}</button>}
          {extraMenuItems?.(checklist)}
          <button onClick={() => onDelete(checklist)} role="menuitem" type="button">{t('admin.checklists.delete', 'Delete')}</button>
        </>
      ),
    };
  }
  const emptyAreaProps = onCreateFolder || onCreateChecklist ? { onContextMenu: menu.triggerProps({ kind: 'empty' }).onContextMenu } : {};
  const menuContent = contextMenuContent();
  const dash = '—';
  // PR 327: the status is a badge plus one explicit next-step button (not a free dropdown), so the
  // common transitions read as actions ("Publish") and archive/delete live behind the row menu.
  const statusActionLabels: Record<ChecklistStatus, string> = {
    published: t('admin.checklists.action.publish', 'Publish'),
    draft: t('admin.checklists.action.toDraft', 'Move to draft'),
    archived: t('admin.checklists.action.archive', 'Archive'),
  };
  const columns = [
    { key: 'title', label: t('admin.checklists.col.title', 'Title'), priority: 'primary', sortable: Boolean(onSortChange), render: (row) => row.kind === 'sheet' ? plainText(row.checklist.title) : (
      <span className="checklist-library__folder">
        <FolderGlyph color={row.folder.color} />
        <button className="checklist-library__open" onClick={() => onOpenFolder?.(row.folder)} type="button" aria-label={t('admin.checklists.folders.openFolder', 'Open folder: {{name}}', { name: row.folder.name })}>{row.folder.name}</button>
        {!row.folder.visibleToStaff && (() => {
          const named = row.folder.sharedUsers?.length ?? 0;
          const roles = row.folder.accessRoles ?? [];
          const roleNames = roles.map((role) => t(`admin.checklists.folders.roles.${role}`, role)).join(', ');
          const label = roles.length > 0 ? t('admin.checklists.folders.rolesBadge', 'Opened to roles: {{roles}}', { roles: roleNames }) + (named > 0 ? ` +${named}` : '') : named > 0 ? t('admin.checklists.folders.sharedBadge', 'Opened to employees: {{count}}', { count: named }) : t('admin.checklists.folders.closed', 'Closed folder: visible only to its creator and administrators');
          return <span className="checklist-library__lock" role="img" aria-label={label} title={label}>
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 10V8a5 5 0 0 1 10 0v2h1a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm2 0h6V8a3 3 0 0 0-6 0Z" /></svg>
            {named > 0 && <span>{named}</span>}
          </span>;
        })()}
      </span>
    ) },
    ...(childFolders ? [{ key: 'type', label: t('admin.checklists.col.type', 'Type'), priority: 'secondary' as const, render: (row: LibraryRow) => row.kind === 'folder' ? t('admin.checklists.folders.typeFolder', 'Folder') : t('admin.checklists.folders.typeChecklist', 'Checklist') }] : []),
    { key: 'items', label: t('admin.checklists.col.items', 'Items'), priority: 'secondary', render: (row) => {
      if (row.kind === 'sheet') return row.checklist.items.length;
      const counts = folderDirectCounts(folders ?? [], sheetsForCounts, row.folder.id);
      return t('admin.checklists.folders.contents', 'Folders: {{folders}}, checklists: {{sheets}}', counts);
    } },
    { key: 'assignments', label: t('admin.checklists.col.assignments', 'Assignments'), priority: 'secondary', align: 'end' as const, render: (row) => row.kind === 'sheet'
      ? row.checklist.assignmentCount ?? dash
      : folderAssignmentTotal(folders ?? [], sheetsForCounts, row.folder.id) } as Column<LibraryRow>,
    { key: 'access', label: t('admin.checklists.col.access', 'Access'), priority: 'secondary', render: (row) => row.kind === 'sheet' ? <ChecklistAccessBadge checklist={row.checklist} t={t} /> : dash },
    { key: 'scoring', label: t('admin.checklists.col.scoring', 'Scoring'), priority: 'secondary', render: (row) => row.kind === 'folder' ? dash : (
      <>
        <Badge variant="neutral">{scoringModeLabels[row.checklist.scoringMode]}</Badge>
        {row.checklist.hasModuleOverrides && <> <Badge variant="neutral">{t('admin.checklists.moduleSettings.badge', 'Own module settings')}</Badge></>}
      </>
    ) },
    ...(folders && showFolderPath ? [{ key: 'folder', label: t('admin.checklists.col.folder', 'Folder'), priority: 'secondary' as const, render: (row: LibraryRow) => row.kind === 'sheet' ? folderPathLabel(folders, row.checklist.folderId) || dash : dash }] : []),
    { key: 'createdBy', label: t('admin.checklists.col.createdBy', 'Created by'), priority: 'secondary', render: (row) => creatorName(row.kind === 'sheet' ? row.checklist : row.folder) },
    { key: 'createdAt', label: t('admin.checklists.col.createdAt', 'Created'), priority: 'secondary', sortable: Boolean(onSortChange), render: (row) => formatDate((row.kind === 'sheet' ? row.checklist : row.folder).createdAt, undefined, { dateStyle: 'medium', timeStyle: 'short' }) },
    {
      key: 'status',
      label: t('admin.checklists.col.status', 'Status'),
      priority: 'primary',
      render: (row) => {
        if (row.kind === 'folder') return dash;
        const checklist = row.checklist;
        const next = checklistStatusAction(checklist.status);
        return (
          <div className="td-actions">
            <Badge variant={STATUS_BADGE_VARIANT[checklist.status]}>{statusLabels[checklist.status]}</Badge>
            <Button onClick={() => void onStatusChange(checklist, next)} size="sm" type="button" variant="secondary">
              {next === 'draft' && checklist.status === 'archived' ? t('admin.checklists.action.restore', 'Restore as draft') : statusActionLabels[next]}
            </Button>
          </div>
        );
      },
    },
    {
      key: 'actions',
      label: '',
      priority: 'secondary',
      render: (row) => {
        if (row.kind === 'folder') {
          const folder = row.folder;
          return (
            <div className="td-actions">
              <Menu
                align="end"
                buttonClassName="ds-button ds-button--secondary ds-button--sm"
                label={<><span aria-hidden="true">⋮</span><span className="ui-visually-hidden">{t('admin.checklists.folders.actions', 'Folder actions: {{name}}', { name: folder.name })}</span></>}
              >
                <button onClick={() => onOpenFolder?.(folder)} role="menuitem" type="button">{t('admin.checklists.folders.open', 'Open')}</button>
                {folder.canManage && <button onClick={() => onRenameFolder?.(folder)} role="menuitem" type="button">{t('admin.checklists.folders.renameFolder', 'Rename folder')}</button>}
                {folder.canManage && onMoveFolder && <button onClick={() => onMoveFolder(folder)} role="menuitem" type="button">{t('admin.checklists.folders.moveOpen', 'Move to folder…')}</button>}
                {folder.canManage && <button onClick={() => onDeleteFolder?.(folder)} role="menuitem" type="button">{t('admin.checklists.folders.delete', 'Delete')}</button>}
              </Menu>
            </div>
          );
        }
        const checklist = row.checklist;
        return (
          <div className="td-actions">
            <Button onClick={() => onEdit(checklist)} size="sm" type="button" variant="secondary">{t('admin.checklists.edit', 'Edit')}</Button>
            <Button onClick={() => void onCopy(checklist)} size="sm" type="button" variant="secondary">{t('admin.checklists.copy', 'Copy')}</Button>
            <Menu
              align="end"
              buttonClassName="ds-button ds-button--secondary ds-button--sm"
              label={<><span aria-hidden="true">⋮</span><span className="ui-visually-hidden">{t('admin.checklists.rowActions', 'Actions')}</span></>}
            >
              {checklist.status !== 'archived' && (
                <button onClick={() => void onStatusChange(checklist, 'archived')} role="menuitem" type="button">
                  {statusActionLabels.archived}
                </button>
              )}
              {onMove && <button onClick={() => onMove(checklist)} role="menuitem" type="button">{t('admin.checklists.folders.moveOpen', 'Move to folder…')}</button>}
              {extraMenuItems?.(checklist)}
              <button onClick={() => onDelete(checklist)} role="menuitem" type="button">{t('admin.checklists.delete', 'Delete')}</button>
            </Menu>
          </div>
        );
      },
    },
  ] satisfies Column<LibraryRow>[];
  const cardsView = view === 'cards' && cover;
  const card = (checklist: ChecklistSummary) => <LibraryItemCard
    href={`/admin/checklists?checklistId=${encodeURIComponent(checklist.id)}`} onOpen={() => onEdit(checklist)} title={plainText(checklist.title)} cover={cover!(checklist)}
    coverNode={checklist.coverUpdatedAt ? <ChecklistCover checklistId={checklist.id} coverUpdatedAt={checklist.coverUpdatedAt} title={checklist.title} ratio="auto" /> : undefined}
    status={statusLabels[checklist.status]} text={t('admin.checklists.col.items', 'Items') + ': ' + checklist.items.length}
    left={creatorName(checklist)} right={formatDate(checklist.createdAt, undefined, { dateStyle: 'medium' })}
    menu={<Menu align="end" buttonClassName="ds-button ds-button--secondary ds-button--sm"
      label={<><span aria-hidden="true">⋯</span><span className="ui-visually-hidden">{t('admin.checklists.rowActions', 'Actions')}</span></>}>
      <button onClick={() => onEdit(checklist)} role="menuitem" type="button">{t('admin.checklists.edit', 'Edit')}</button>
      <button onClick={() => void onCopy(checklist)} role="menuitem" type="button">{t('admin.checklists.copy', 'Copy')}</button>
      {checklist.status !== 'archived' && <button onClick={() => void onStatusChange(checklist, 'archived')} role="menuitem" type="button">{statusActionLabels.archived}</button>}
      {onMove && <button onClick={() => onMove(checklist)} role="menuitem" type="button">{t('admin.checklists.folders.moveOpen', 'Move to folder…')}</button>}
      {extraMenuItems?.(checklist)}
      {onCover && <button onClick={() => onCover(checklist)} role="menuitem" type="button">{t('libraryCards.cover.menu', 'Cover…')}</button>}
      <button onClick={() => onDelete(checklist)} role="menuitem" type="button">{t('admin.checklists.delete', 'Delete')}</button>
    </Menu>} />;
  if (cardsView) {
    return <div {...emptyAreaProps} style={EMPTY_AREA_STYLE}>
      <div aria-label={t('admin.checklists.title', 'Checklists')} className="lib-cards" role="list">
        {libraryRows.length === 0 ? <p className="lib-cards__empty">{emptyMessage ?? t('admin.checklists.empty', 'No checklists found.')}</p> : libraryRows.map((row) => row.kind === 'folder' ? (
          <div className="lib-folder" key={row.key} role="listitem" {...(onDropToFolder ? sheetDrag.drop(row.folder.id, (id, folderId) => { const sheet = rows.find((candidate) => candidate.id === id); if (sheet && folderId) onDropToFolder(sheet, folderId); }) : {})}>
            <FolderGlyph color={row.folder.color} />
            <span className="lib-folder__text">
              <button className="lib-folder__open" onClick={() => onOpenFolder?.(row.folder)} type="button" aria-label={t('admin.checklists.folders.openFolder', 'Open folder: {{name}}', { name: row.folder.name })}>{row.folder.name}</button>
              <span className="lib-folder__meta">{t('admin.checklists.folders.contents', 'Folders: {{folders}}, checklists: {{sheets}}', folderDirectCounts(folders ?? [], sheetsForCounts, row.folder.id))}</span>
            </span>
            <Menu align="end" buttonClassName="ds-button ds-button--secondary ds-button--sm"
              label={<><span aria-hidden="true">⋮</span><span className="ui-visually-hidden">{t('admin.checklists.folders.actions', 'Folder actions: {{name}}', { name: row.folder.name })}</span></>}>
              <button onClick={() => onOpenFolder?.(row.folder)} role="menuitem" type="button">{t('admin.checklists.folders.open', 'Open')}</button>
              {row.folder.canManage && <button onClick={() => onRenameFolder?.(row.folder)} role="menuitem" type="button">{t('admin.checklists.folders.renameFolder', 'Rename folder')}</button>}
              {row.folder.canManage && onMoveFolder && <button onClick={() => onMoveFolder(row.folder)} role="menuitem" type="button">{t('admin.checklists.folders.moveOpen', 'Move to folder…')}</button>}
              {row.folder.canManage && <button onClick={() => onDeleteFolder?.(row.folder)} role="menuitem" type="button">{t('admin.checklists.folders.delete', 'Delete')}</button>}
            </Menu>
          </div>
        ) : (
          <div className="lib-cards__item" key={row.key} role="listitem" {...(onDropToFolder ? { draggable: true, onDragStart: (event: DragEvent) => sheetDrag.start(event, row.checklist.id) } : {})}>
            {card(row.checklist)}
          </div>
        ))}
      </div>
      <ContextMenu label={menuContent.label} onClose={menu.close} state={menu.state}>{menuContent.items}</ContextMenu>
    </div>;
  }
  return <div {...emptyAreaProps} style={EMPTY_AREA_STYLE}><DataTable label={t('admin.checklists.title', 'Checklists')} columns={columns} rows={libraryRows} rowProps={rowProps}
    selection={selectedKeys && onSelectionChange ? {
      selectedKeys,
      onChange: onSelectionChange,
      selectedLabel: (count) => t('common.selectedCount', { count }),
      selectAllLabel: t('admin.checklists.bulk.selectAllRows', 'Select all folders and checklists in this folder'),
      rowLabel: (row) => row.kind === 'sheet' ? t('admin.checklists.bulk.selectRow', 'Select checklist: {{title}}', { title: plainText(row.checklist.title) }) : t('admin.checklists.bulk.selectFolderRow', 'Select folder: {{name}}', { name: row.folder.name }),
    } : undefined}
    batchActions={batchActions ? (selectedRows: LibraryRow[]) => batchActions({
      sheets: selectedRows.flatMap((row) => (row.kind === 'sheet' ? [row.checklist] : [])),
      folders: selectedRows.flatMap((row) => (row.kind === 'folder' ? [row.folder] : [])),
    }) : undefined}
    sort={sort} onSortChange={onSortChange}
    keyExtractor={(row) => row.key} emptyMessage={emptyMessage ?? t('admin.checklists.empty', 'No checklists found.')}
    responsiveDetails={{
      label: t('courses.details'),
      expandLabel: (row) => `${t('courses.details')}: ${row.kind === 'sheet' ? plainText(row.checklist.title) : row.folder.name}`,
      collapseLabel: (row) => `${t('courses.details')}: ${row.kind === 'sheet' ? plainText(row.checklist.title) : row.folder.name}`,
    }} />
    <ContextMenu label={menuContent.label} onClose={menu.close} state={menu.state}>{menuContent.items}</ContextMenu>
  </div>;
}
