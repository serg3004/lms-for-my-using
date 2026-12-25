import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AddMaterialWindow } from '../features/material-library/AddMaterialWindow.js';
import { MaterialDrawer } from '../features/material-library/MaterialDrawer.js';
import { filterMaterials, isSearching, type MaterialSort } from '../features/material-library/materialFilters.js';
import { MaterialCard, MaterialToolbar, materialColumns } from '../features/material-library/MaterialViews.js';
import { useMaterialActions } from '../features/material-library/useMaterialActions.js';
import { AdminPageHeader, AdminPageLayout, ConfirmDialog, type AdminNavItem } from '../shared/adminPage.js';
import { getMaterialSummary, listMaterialLibrary, type LibraryMaterial, type MaterialSummary, type MaterialType } from '../shared/api/materialLibrary.js';
import { FolderCreateMenu } from '../shared/folders/FolderCreateMenu.js';
import { FolderLibraryTable, type FolderLibraryActions } from '../shared/folders/FolderLibraryTable.js';
import { canAddSubfolder } from '../shared/folders/folderTree.js';
import { useLibraryFolders } from '../shared/folders/useLibraryFolders.js';
import { PageTabs, useListView } from '../shared/libraryChrome.js';
import { useToast } from '../shared/learning.js';
import { LineIcon } from '../shared/lineIcons.js';
import { Button, Menu } from '../shared/ui.js';

/**
 * PR 582 + stage 28.3: the library of materials. A material lives here on its own, in folders, and is connected to courses and
 * lessons from its drawer. Disconnecting never deletes it; deleting warns where it is connected.
 */
export function AdminMaterialLibraryPage() {
  const { t } = useTranslation();
  const library = useLibraryFolders('material');
  const libraryActions = useRef<FolderLibraryActions>(null);
  const [materials, setMaterials] = useState<LibraryMaterial[] | null>(null);
  const [summary, setSummary] = useState<MaterialSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [view, setView] = useListView('materials');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<MaterialSort>('new');
  const [type, setType] = useState<'all' | MaterialType>('all');
  const [archive, setArchive] = useState(false);
  const toast = useToast();

  const openFolderId = library.status === 'loaded' ? library.id : null;
  const folders = library.data?.folders ?? [];

  async function load() {
    try {
      const [list, counts] = await Promise.all([listMaterialLibrary(), getMaterialSummary()]);
      setMaterials(list);
      setSummary(counts);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  useEffect(() => { void load(); }, []);

  const searching = isSearching({ archive, type, query });
  const shown = useMemo(
    () => filterMaterials(materials ?? [], { query, type, archive, sort, folder: library.data ? openFolderId : undefined }),
    [materials, archive, type, query, sort, library.data, openFolderId],
  );
  const folderName = (id: string | null) => folders.find((folder) => folder.id === id)?.name ?? '—';
  const opened = materials?.find((material) => material.id === openId) ?? null;
  const reload = async () => { await Promise.all([load(), library.reload()]); };
  const actions = useMaterialActions({ t, say: (text) => toast.show(text), reload, onFailed: () => setFailed(true), onGone: () => setOpenId(null) });

  /** The items of the «⋯» menu of a material (a tile, a row and the drawer share them). */
  function menuItems(material: LibraryMaterial, withOpen = true) {
    return <>
      {withOpen ? <button onClick={() => setOpenId(material.id)} role="menuitem" type="button">{t('learn.mat.open')}</button> : null}
      <button onClick={() => actions.copy(material)} role="menuitem" type="button">{material.kind === 'link' ? t('learn.mat.copyLink') : t('learn.mat.copyName')}</button>
      <button onClick={() => libraryActions.current?.moveItems([material.id])} role="menuitem" type="button">{t('learn.mat.move')}</button>
      {material.status === 'archived'
        ? <button onClick={() => void actions.archiveMany([material], 'active')} role="menuitem" type="button">{t('learn.mat.fromArchive')}</button>
        : <button onClick={() => void actions.archiveMany([material], 'archived')} role="menuitem" type="button">{t('learn.mat.toArchive')}</button>}
      <button className="ds-menu__danger" disabled={actions.busy} onClick={() => void actions.askDelete([material])} role="menuitem" type="button">{t('learn.mat.delete')}</button>
    </>;
  }
  const moreButton = (material: LibraryMaterial) => (
    <Menu align="end" ariaLabel={`${t('learn.mat.actions')}: ${material.title}`} buttonClassName="ds-button ds-button--text ds-button--icon" label={<LineIcon name="more" size={18} />}>
      {menuItems(material)}
    </Menu>
  );
  const columns = materialColumns(t, folderName, (material) => setOpenId(material.id), moreButton);
  const navItems: AdminNavItem[] = [{ label: t('admin.materials.title', 'Materials'), href: '/admin/materials', isCurrent: true }];
  const { deletion } = actions;

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
      <div className="hd-page lr-page">
        <PageTabs items={[{ href: '/admin/materials', label: t('learn.mat.tabMaterials'), current: true }, { href: '/admin/analytics', label: t('learn.mat.tabAnalytics') }]} />
        <AdminPageHeader
          eyebrow={t('learn.mat.eyebrow')}
          title={t('admin.materials.title', 'Materials')}
          subtitle={t('learn.mat.subtitle')}
          action={library.data
            ? <FolderCreateMenu canCreateFolder={canAddSubfolder(library.data.folders, library.id)} itemLabel={t('admin.materialLibrary.createMenu.material', 'Material')} onCreateFolder={() => libraryActions.current?.createFolder()} onCreateItem={() => setAdding(true)} t={t} />
            : <Button type="button" onClick={() => setAdding(true)}>+ {t('admin.materialLibrary.create', 'Add material')}</Button>}
        />
        {failed && <p className="admin-form__error" role="alert">{t('admin.materialLibrary.loadError', 'Unable to load the material library.')}</p>}
        <MaterialToolbar archive={archive} onArchive={setArchive} onQuery={setQuery} onSort={setSort} onType={setType} onView={setView} query={query} sort={sort} summary={summary} t={t} type={type} view={view} />
        <FolderLibraryTable<LibraryMaterial>
          actionsRef={libraryActions} library={library} items={shown} columns={columns} itemTitle={(material) => material.title}
          view={view} renderCard={(material) => <MaterialCard material={material} menu={moreButton(material)} onOpen={() => setOpenId(material.id)} t={t} />} plainFolders
          showFolders={!searching} afterChange={() => void load()} label={t('admin.materialLibrary.title', 'Material library')}
          emptyMessage={t('learn.mat.emptyList')} t={t}
          toolbar={library.data && !openFolderId && !searching && shown.length === 0 ? <div aria-hidden="true" className="lr-card" /> : undefined}
          itemBatchActions={(selected, clear) => <>
            <Button size="sm" type="button" variant="secondary" onClick={() => { void actions.archiveMany(selected, archive ? 'active' : 'archived'); clear(); }}>{archive ? t('learn.mat.fromArchive') : t('learn.mat.toArchive')}</Button>
            <Button size="sm" type="button" variant="secondary" disabled={actions.busy} onClick={() => { void actions.askDelete(selected); clear(); }}>{t('learn.mat.delete')}</Button>
          </>}
        />
      </div>

      {adding ? <AddMaterialWindow folders={folders} folderId={openFolderId} onClose={() => setAdding(false)} onAdded={(count) => { setAdding(false); toast.show(t('learn.mat.addedN', { count })); void reload(); }} /> : null}
      <MaterialDrawer
        folders={folders} material={opened} notify={(text, tone) => toast.show(text, tone)} onChanged={() => void reload()} onClose={() => setOpenId(null)}
        onMore={(material) => <Menu align="start" ariaLabel={t('learn.mat.more')} buttonClassName="ds-button ds-button--secondary ds-button--md" label={<><LineIcon name="more" size={16} />{t('learn.mat.more')}</>}>{menuItems(material, false)}</Menu>}
      />
      <ConfirmDialog
        open={deletion !== null} variant="danger"
        title={deletion && deletion.ids.length > 1 ? t('learn.mat.removeConfirmTitle') : t('admin.materialLibrary.deleteTitle', 'Delete material?')} message={deletion?.message ?? ''}
        confirmLabel={t('common.delete', 'Delete')} cancelLabel={t('common.cancel', 'Cancel')}
        onConfirm={() => void actions.confirmDelete()} onCancel={() => actions.setDeletion(null)}
      />
      {toast.node}
    </AdminPageLayout>
  );
}
