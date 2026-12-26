import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { FolderColor } from '@lms/shared/constants/folder-colors';

import type { ItemKind, ProjectItem } from '../../shared/api/materialProjects.js';
import { FolderGlyph } from '../../shared/folders/FolderTree.js';
import { formatShortDate } from '../../shared/formatDate.js';
import { LineIcon, type LineIconName } from '../../shared/lineIcons.js';
import { Button, Menu } from '../../shared/ui.js';

export const KIND_ICON: Record<ItemKind, LineIconName> = { folder: 'folder', course: 'book', path: 'trend', longread: 'layers', checklist: 'check', test: 'task', task: 'task', link: 'link', material: 'file' };

const LINKS: Record<string, (id: string) => string> = {
  course: (id) => `/admin/courses/${id}`,
  longread: (id) => `/admin/longreads/${id}`,
  assessment: (id) => `/admin/assessments/${id}/edit`,
};
const FIXED_LINKS: Record<string, string> = { checklist: '/admin/checklists', material: '/admin/materials' };

/** Where a record opens: its own address, or the place in the library where the object is edited. */
function itemLink(item: ProjectItem): string | null {
  if (item.url) return item.url;
  if (!item.refType) return null;
  if (item.refType in FIXED_LINKS) return FIXED_LINKS[item.refType]!;
  return item.refId && LINKS[item.refType] ? LINKS[item.refType]!(item.refId) : null;
}

function ItemTile({ item }: { item: ProjectItem }) {
  return item.kind === 'folder' && item.color
    ? <span className="lm-tile lm-tile--folder"><FolderGlyph color={item.color as FolderColor} /></span>
    : <span className="lm-tile"><LineIcon name={KIND_ICON[item.kind]} size={18} /></span>;
}

/** The name of a record: a folder opens in the project, an object of the library opens where it is edited. */
function ItemName({ item, onOpenFolder }: { item: ProjectItem; onOpenFolder?: (id: string) => void }) {
  const { t } = useTranslation();
  const link = itemLink(item);
  const inner = <><ItemTile item={item} /><b>{item.title}</b></>;
  if (item.kind === 'folder') {
    return onOpenFolder ? <button className="lm-name" onClick={() => onOpenFolder(item.id)} type="button">{inner}</button> : <span className="lm-name">{inner}</span>;
  }
  if (!link || item.missing) return <span className="lm-name">{inner}{item.missing ? <small className="hm-muted"> {t('admin.mp.missing', 'removed from the library')}</small> : null}</span>;
  return link.startsWith('http')
    ? <a className="lm-name" href={link} rel="noreferrer noopener" target="_blank">{inner}</a>
    : <Link className="lm-name" to={link}>{inner}</Link>;
}

export type SortKey = 'title' | 'kind' | 'assignments' | 'updatedAt';
type Sort = { key: SortKey; dir: 1 | -1 };
export type RowActions = {
  canEdit: boolean; canAssign: boolean; onOpenFolder?: (id: string) => void; onFavorite?: (item: ProjectItem) => void;
  onRename: (item: ProjectItem) => void; onDelete: (item: ProjectItem) => void; showProject?: boolean;
  selected?: ReadonlySet<string>; onSelect?: (ids: string[], on: boolean) => void;
};

function SortHeader({ id, label, sort, onSort, className }: { id: SortKey; label: string; sort: Sort; onSort: (key: SortKey) => void; className?: string }) {
  const current = sort.key === id;
  return (
    <th aria-sort={current ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'} className={className} scope="col">
      <button className="lm-sort" onClick={() => onSort(id)} type="button">{label}{current ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</button>
    </th>
  );
}

function sortValue(item: ProjectItem, key: SortKey, lang: string) {
  if (key === 'title') return item.title.toLocaleLowerCase(lang);
  if (key === 'kind') return item.kind;
  return key === 'assignments' ? (item.assignments ?? -1) : item.updatedAt;
}

/** Folders first, then by the chosen column. */
function sortItems(items: ProjectItem[], sort: Sort, lang: string) {
  return [...items].sort((a, b) => {
    const folders = Number(b.kind === 'folder') - Number(a.kind === 'folder');
    if (folders) return folders;
    const left = sortValue(a, sort.key, lang);
    const right = sortValue(b, sort.key, lang);
    return left < right ? -sort.dir : left > right ? sort.dir : 0;
  });
}

function RowButtons({ item, actions, trash, onRestore }: { item: ProjectItem; actions?: RowActions; trash?: boolean; onRestore?: (item: ProjectItem) => void }) {
  const { t } = useTranslation();
  return (
    <>
      {trash && onRestore ? <Button onClick={() => onRestore(item)} size="sm" type="button" variant="secondary">{t('admin.mp.restore', 'Restore')}</Button> : null}
      {actions?.onFavorite && item.kind !== 'folder' ? (
        <button aria-label={t('learn.lm.favorite')} aria-pressed={item.favorite} className={`lr-iconbtn lm-fav${item.favorite ? ' is-on' : ''}`} onClick={() => actions.onFavorite?.(item)} type="button"><LineIcon name="star" size={18} /></button>
      ) : null}
      {actions?.canEdit ? (
        <Menu align="end" ariaLabel={t('admin.mp.rowMenu', 'Actions for {{name}}', { name: item.title })} buttonClassName="lr-iconbtn" label={<LineIcon name="more" size={18} />}>
          {item.refType ? null : <button onClick={() => actions.onRename(item)} role="menuitem" type="button"><LineIcon name="pen" size={16} /> {t('admin.mp.renameItem', 'Rename')}</button>}
          <button onClick={() => actions.onDelete(item)} role="menuitem" type="button"><LineIcon name="trash" size={16} /> {t('admin.mp.deleteItem', 'Move to trash')}</button>
        </Menu>
      ) : null}
    </>
  );
}

function ItemRow({ item, actions, withProject, trash, onRestore, lang }: { item: ProjectItem; actions?: RowActions; withProject: boolean; trash?: boolean; onRestore?: (item: ProjectItem) => void; lang: string }) {
  const { t } = useTranslation();
  const picked = actions?.selected?.has(item.id) ?? false;
  const assignments = actions?.canAssign && item.assignments !== null ? <Link to="/admin/assignments">{item.assignments}</Link> : (item.assignments ?? '—');
  return (
    <tr className={picked ? 'is-selected' : undefined}>
      {actions?.onSelect ? <td className="lm-check"><input aria-label={t('learn.lm.select')} checked={picked} onChange={(event) => actions.onSelect?.([item.id], event.target.checked)} type="checkbox" /></td> : null}
      <td><ItemName item={item} onOpenFolder={actions?.onOpenFolder} /></td>
      <td className="lm-hide">{t(`admin.mp.kind.${item.kind}`, item.kind)}</td>
      {withProject ? <td className="lm-hide">{item.projectName ?? '—'}</td> : null}
      <td className="lm-hide">{assignments}</td>
      <td className="lm-hide">{item.author ?? '—'}</td>
      <td className="lm-hide">{formatShortDate(item.updatedAt, lang)}</td>
      <td className="lr-end"><RowButtons actions={actions} item={item} onRestore={onRestore} trash={trash} /></td>
    </tr>
  );
}

export function ItemsTable({ items, actions, trash, onRestore }: { items: ProjectItem[]; actions?: RowActions; trash?: boolean; onRestore?: (item: ProjectItem) => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language ?? 'en';
  const [sort, setSort] = useState<Sort>({ key: 'title', dir: 1 });
  const rows = useMemo(() => sortItems(items, sort, lang), [items, sort, lang]);
  const onSort = (key: SortKey) => setSort((current) => (current.key === key ? { key, dir: current.dir === 1 ? -1 : 1 } : { key, dir: 1 }));
  const picked = actions?.selected;
  const everyOn = rows.length > 0 && rows.every((row) => picked?.has(row.id));
  const withProject = Boolean(trash || actions?.showProject);

  return (
    <div className="lr-card">
      <table className="lr-table lm-table">
        <thead>
          <tr>
            {actions?.onSelect ? <th className="lm-check" scope="col"><input aria-label={t('learn.lm.selectAll')} checked={everyOn} onChange={() => actions.onSelect?.(rows.map((row) => row.id), !everyOn)} type="checkbox" /></th> : null}
            <SortHeader id="title" label={t('admin.mp.col.name', 'Name')} onSort={onSort} sort={sort} />
            <SortHeader className="lm-hide" id="kind" label={t('admin.mp.col.type', 'Type')} onSort={onSort} sort={sort} />
            {withProject ? <th className="lm-hide" scope="col">{t('admin.mp.col.project', 'Project')}</th> : null}
            <SortHeader className="lm-hide" id="assignments" label={t('admin.mp.col.assignments', 'Assignments')} onSort={onSort} sort={sort} />
            <th className="lm-hide" scope="col">{t('learn.lm.colAuthor')}</th>
            <SortHeader className="lm-hide" id="updatedAt" label={t('admin.mp.col.changed', 'Changed')} onSort={onSort} sort={sort} />
            <th scope="col"><span className="ui-visually-hidden">{t('admin.mp.col.actions', 'Actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => <ItemRow actions={actions} item={item} key={item.id} lang={lang} onRestore={onRestore} trash={trash} withProject={withProject} />)}
        </tbody>
      </table>
    </div>
  );
}
