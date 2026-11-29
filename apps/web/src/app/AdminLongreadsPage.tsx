import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader, AdminPageLayout } from '../shared/adminPage.js';
import { listLongreads, type LongreadListItem } from '../shared/api/longreads.js';
import { FolderLibraryTable, type FolderLibraryActions } from '../shared/folders/FolderLibraryTable.js';
import { canAddSubfolder } from '../shared/folders/folderTree.js';
import { useLibraryFolders } from '../shared/folders/useLibraryFolders.js';
import { Badge, Button, type Column } from '../shared/ui.js';

/**
 * PR 550: the longreads of the organization in folders, the same table and the same folder actions as courses, materials
 * and tests (tree, rename, move, delete with the consequences shown, bulk actions, colour, access). Creating a longread
 * outside a course and plugging it into courses come with the list's own actions (PR 551).
 */
export function AdminLongreadsPage() {
  const { t, i18n } = useTranslation();
  const library = useLibraryFolders('longread');
  const libraryActions = useRef<FolderLibraryActions>(null);
  const [items, setItems] = useState<LongreadListItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    try { setItems(await listLongreads()); setFailed(false); } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const openFolderId = library.status === 'loaded' ? library.id : null;
  const term = search.trim().toLocaleLowerCase();
  const shown = useMemo(() => (items ?? []).filter((item) => (term ? true : library.data ? item.folderId === openFolderId : true) && (!term || item.title.toLocaleLowerCase().includes(term))), [items, term, library.data, openFolderId]);
  const date = (value: string) => new Date(value).toLocaleDateString(i18n.language);

  const columns: Column<LongreadListItem>[] = [
    { key: 'title', priority: 'primary', label: t('admin.longreadList.colTitle', 'Title'), render: (item) => <a href={`/admin/longreads/${encodeURIComponent(item.id)}`}>{item.title}</a> },
    { key: 'status', priority: 'secondary', label: t('admin.longreadList.colStatus', 'State'), render: (item) => <Badge variant={item.published ? 'published' : 'draft'}>{item.published ? t('admin.longreadList.published', 'Published') : t('admin.longreadList.draft', 'Draft')}</Badge> },
    { key: 'courses', priority: 'secondary', label: t('admin.longreadList.colCourses', 'In courses'), render: (item) => item.courses.length > 0 ? <span title={item.courses.map((course) => course.title).join(', ')}>{t('admin.longreadList.coursesCount', { count: item.courses.length })}</span> : t('admin.longreadList.notUsed', 'Not used in a course') },
    { key: 'updated', priority: 'secondary', label: t('admin.longreadList.colUpdated', 'Changed'), render: (item) => date(item.updatedAt) },
    /** The folder rows put their actions menu here; a longread row has none until the list's own actions come (PR 551). */
    { key: 'actions', priority: 'secondary', label: '', render: () => null },
  ];

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={[{ label: t('admin.longreadList.title', 'Longreads'), href: '/admin/longreads', isCurrent: true }]}>
      <AdminPageHeader
        eyebrow={t('admin.longreadList.eyebrow', 'Materials')}
        title={t('admin.longreadList.title', 'Longreads')}
        subtitle={t('admin.longreadList.subtitle', 'Longreads are kept in folders and plugged into courses.')}
        action={library.data ? <Button variant="primary" type="button" disabled={!canAddSubfolder(library.data.folders, library.id)} onClick={() => libraryActions.current?.createFolder()}>+ {t('admin.longreadList.newFolder', 'New folder')}</Button> : undefined}
      />
      {failed && <p className="admin-form__error" role="alert">{t('admin.longreadList.loadError', 'Unable to load the longreads.')}</p>}
      <FolderLibraryTable<LongreadListItem>
        actionsRef={libraryActions} library={library} items={shown} columns={columns} itemTitle={(item) => item.title}
        showFolders={!term} afterChange={() => void load()} label={t('admin.longreadList.title', 'Longreads')}
        toolbar={<input type="search" value={search} maxLength={100} placeholder={t('admin.longreadList.search', 'Search')} aria-label={t('admin.longreadList.searchLabel', 'Search longreads')} onChange={(event) => setSearch(event.target.value)} />}
        emptyMessage={t('admin.longreadList.empty', 'No longreads here yet.')} t={t}
      />
    </AdminPageLayout>
  );
}
