import type { TFunction } from 'i18next';

import type { LibraryMaterial, MaterialSummary, MaterialType } from '../../shared/api/materialLibrary.js';
import { MATERIAL_TYPES } from '../../shared/api/materialLibrary.js';
import { formatShortDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { SearchInput, type Column } from '../../shared/ui.js';
import { ViewSwitch } from '../../shared/libraryChrome.js';
import { KindCover, KIND_LOOK, formatSize, materialSubtitle } from './materialKinds.js';
import type { MaterialSort } from './materialFilters.js';
import { FileState } from './FileState.js';

function UsedBadge({ material, short = false, t }: { material: LibraryMaterial; short?: boolean; t: TFunction }) {
  const count = material.usedIn.length;
  if (count === 0) return short ? <span>—</span> : <span className="lr-badge">{t('learn.mat.unused')}</span>;
  return <span className="lr-badge lr-badge--info">{short ? null : <LineIcon name="link" size={13} />}{short ? t('learn.mat.places', { count }) : t('learn.mat.used', { count })}</span>;
}

/** The tile of the «Плитки» view. */
export function MaterialCard({ material, menu, onOpen, t }: { material: LibraryMaterial; menu: React.ReactNode; onOpen: () => void; t: TFunction }) {
  return (
    <article className="lr-mc">
      <button aria-label={material.title} className="lr-mc__open" onClick={onOpen} type="button">
        <KindCover className="lr-mc__cover" type={material.type} />
        <span className="lr-mc__body">
          <b>{material.title}</b>
          <small>{materialSubtitle(material, t)}</small>
          <span className="lr-mc__foot"><UsedBadge material={material} t={t} /> <FileState material={material} short /></span>
        </span>
      </button>
      <div className="lr-mc__menu">{menu}</div>
    </article>
  );
}

/** The columns of the «Список» view. */
export function materialColumns(t: TFunction, folderName: (id: string | null) => string, onOpen: (material: LibraryMaterial) => void, menu: (material: LibraryMaterial) => React.ReactNode): Column<LibraryMaterial>[] {
  return [
    { key: 'title', priority: 'primary', label: t('learn.mat.colMaterial'), render: (material) => (
      <button className="lr-person" onClick={() => onOpen(material)} style={{ border: 0, background: 'none', padding: 0, minHeight: 0, color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer' }} type="button">
        <KindCover className="lr-tile" type={material.type} />
        <div><b>{material.title}</b><small>{t(`learn.mat.type.${material.type}`)} <FileState material={material} short /></small></div>
      </button>
    ) },
    { key: 'folder', priority: 'secondary', label: t('learn.mat.colFolder'), render: (material) => folderName(material.folderId) },
    { key: 'size', priority: 'secondary', label: t('learn.mat.colSize'), render: (material) => formatSize(material.sizeBytes, material.kind === 'link', t) },
    { key: 'used', priority: 'secondary', label: t('learn.mat.colUsed'), render: (material) => <UsedBadge material={material} short t={t} /> },
    { key: 'added', priority: 'secondary', label: t('learn.mat.colAdded'), render: (material) => formatShortDate(material.createdAt) },
    { key: 'actions', priority: 'primary', label: '', render: (material) => <div className="td-actions">{menu(material)}</div> },
  ];
}

type ToolbarProps = {
  query: string; onQuery: (next: string) => void;
  sort: MaterialSort; onSort: (next: MaterialSort) => void;
  view: 'cards' | 'table'; onView: (next: 'cards' | 'table') => void;
  type: 'all' | MaterialType; onType: (next: 'all' | MaterialType) => void;
  archive: boolean; onArchive: (next: boolean) => void;
  summary: MaterialSummary | null;
  t: TFunction;
};

/** The search, the order, the switch of views and the chips of the material kinds (and the archive). */
export function MaterialToolbar({ query, onQuery, sort, onSort, view, onView, type, onType, archive, onArchive, summary, t }: ToolbarProps) {
  const chip = (key: 'all' | MaterialType) => (
    <button aria-pressed={!archive && type === key} key={key} onClick={() => { onArchive(false); onType(key); }} type="button">
      {key === 'all' ? null : <LineIcon name={KIND_LOOK[key].icon} />}
      {key === 'all' ? t('learn.mat.allTypes') : t(`learn.mat.type.${key}`)}
      {key === 'all' ? null : <em>{summary?.types[key] ?? 0}</em>}
    </button>
  );
  return (
    <>
      <div className="lib-toolbar">
        <SearchInput value={query} onChange={onQuery} placeholder={t('learn.mat.searchPh')} />
        <select aria-label={t('common.lib.sort')} className="lib-select" onChange={(event) => onSort(event.target.value as MaterialSort)} value={sort}>
          <option value="new">{t('learn.mat.sortNew')}</option>
          <option value="name">{t('learn.mat.sortName')}</option>
          <option value="size">{t('learn.mat.sortSize')}</option>
          <option value="use">{t('learn.mat.sortUse')}</option>
        </select>
        <ViewSwitch labels={{ cards: t('learn.mat.tiles'), table: t('learn.mat.list') }} onChange={onView} value={view} />
      </div>
      <div aria-label={t('learn.mat.allTypes')} className="lr-chips" role="group">
        <button aria-pressed={archive} onClick={() => onArchive(!archive)} type="button"><LineIcon name="zip" />{t('learn.mat.archive')}<em>{summary?.archived ?? 0}</em></button>
        {chip('all')}
        {MATERIAL_TYPES.map((key) => chip(key))}
      </div>
    </>
  );
}
