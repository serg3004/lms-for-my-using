import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { useOptionalSession } from '../shared/session.js';
import { AdminPageHeader, AdminPageLayout } from '../shared/adminPage.js';
import { listCourses } from '../shared/api/courses.js';
import { ApiClientError } from '../shared/apiClient.js';
import { deleteLongread, listLongreads, type LongreadList, type LongreadListItem, type LongreadListQuery } from '../shared/api/longreads.js';
import { AttachToCourseDialog } from '../features/longread-library/AttachToCourseDialog.js';
import { LongreadAssignDialog } from '../features/longread-library/LongreadAssignDialog.js';
import { ImportLongreadDialog } from '../features/longread-library/LongreadExchangeDialogs.js';
import { CreateLongreadDialog } from '../features/longread-library/CreateLongreadDialog.js';
import { FolderCreateMenu } from '../shared/folders/FolderCreateMenu.js';
import { FolderLibraryTable, type FolderLibraryActions } from '../shared/folders/FolderLibraryTable.js';
import { canAddSubfolder } from '../shared/folders/folderTree.js';
import { useLibraryFolders } from '../shared/folders/useLibraryFolders.js';
import { Badge, Button, ConfirmDialog, Pagination, type Column } from '../shared/ui.js';

const PAGE_SIZE = 50;
type Status = '' | 'published' | 'draft';
type Sort = 'title' | 'updatedAt' | 'createdAt';

/**
 * PR 550, 551: the longreads of the organization. Folders are the shared library folders; the list itself is searched,
 * filtered by state and course, sorted and paged on the server (one answer carries the page, the total and the counts). A
 * longread is created here without a course and used in a course from its row.
 */
export function AdminLongreadsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const currentUser = useOptionalSession()?.currentUser;
  const library = useLibraryFolders('longread');
  const libraryActions = useRef<FolderLibraryActions>(null);
  const [list, setList] = useState<LongreadList | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState<Status>('');
  const [courseId, setCourseId] = useState('');
  const [sort, setSort] = useState<Sort>('title');
  const [page, setPage] = useState(1);
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [attaching, setAttaching] = useState<LongreadListItem | null>(null);
  const [assigning, setAssigning] = useState<LongreadListItem | null>(null);
  const [deleting, setDeleting] = useState<LongreadListItem | null>(null), [deleteBusy, setDeleteBusy] = useState(false), [deleteError, setDeleteError] = useState('');

  const libraryLoading = library.status === 'loading';
  const openFolderId = library.status === 'loaded' ? library.id : null;
  /** A search or a course filter looks through the whole library; otherwise the list is the open folder. */
  const wholeLibrary = term !== '' || courseId !== '';
  const folderId = !wholeLibrary && library.data ? (openFolderId ?? 'root') : undefined;

  useEffect(() => { const timer = window.setTimeout(() => setTerm(search.trim()), 250); return () => window.clearTimeout(timer); }, [search]);
  useEffect(() => { setPage(1); }, [term, status, courseId, sort, folderId]);
  useEffect(() => { void listCourses({ pageSize: 100 }).then((result) => setCourses(result.items.map(({ id, title }) => ({ id, title })))).catch(() => undefined); }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    const query: LongreadListQuery = { sort, page, perPage: PAGE_SIZE, ...(term ? { search: term } : {}), ...(status ? { status } : {}), ...(courseId ? { courseId } : {}), ...(folderId ? { folderId } : {}) };
    try {
      const result = await listLongreads(query, signal);
      if (!signal?.aborted) { setList(result); setFailed(false); }
    } catch { if (!signal?.aborted) setFailed(true); }
  }, [sort, page, term, status, courseId, folderId]);
  useEffect(() => {
    if (libraryLoading) return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, libraryLoading]);

  const date = (value: string) => new Date(value).toLocaleDateString(i18n.language);
  const columns: Column<LongreadListItem>[] = [
    { key: 'title', priority: 'primary', label: t('admin.longreadList.colTitle', 'Title'), render: (item) => <a href={`/admin/longreads/${encodeURIComponent(item.id)}`}>{item.title}</a> },
    { key: 'status', priority: 'secondary', label: t('admin.longreadList.colStatus', 'State'), render: (item) => <Badge variant={item.published ? 'published' : 'draft'}>{item.published ? t('admin.longreadList.published', 'Published') : t('admin.longreadList.draft', 'Draft')}</Badge> },
    { key: 'courses', priority: 'secondary', label: t('admin.longreadList.colCourses', 'In courses'), render: (item) => item.courses.length > 0
      ? <span title={item.courses.map((course) => course.title).join(', ')}>{t('admin.longreadList.coursesCount', { count: item.courses.length })}</span>
      : t('admin.longreadList.notUsed', 'Not used in a course') },
    { key: 'updated', priority: 'secondary', label: t('admin.longreadList.colUpdated', 'Changed'), render: (item) => <span style={{ whiteSpace: 'nowrap' }}>{date(item.updatedAt)}</span> },
    /** The folder rows put their actions menu here; a longread row offers to use it in a course. */
    { key: 'actions', priority: 'secondary', label: '', render: (item) => <div className="td-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'flex-end', whiteSpace: 'nowrap' }}>
      <Button variant="ghost" size="sm" type="button" onClick={() => setAttaching(item)}>{t('admin.longreadList.attach', 'Use in course')}</Button>
      {item.published && <Button variant="ghost" size="sm" type="button" onClick={() => setAssigning(item)}>{t('admin.longreadAssign.open')}</Button>}
      <a href={`/admin/longreads/${encodeURIComponent(item.id)}/analytics`}>{t('longreadAnalytics.open')}</a>
      <Button variant="ghost" size="sm" type="button" aria-label={t('admin.longreadList.deleteItem', { title: item.title })} onClick={() => { setDeleteError(''); setDeleting(item); }}>{t('admin.longreadList.delete')}</Button>
    </div> },
  ];

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true); setDeleteError('');
    try { await deleteLongread(deleting.id); setDeleting(null); void load(); }
    catch (cause) { setDeleteError(cause instanceof ApiClientError && cause.status === 409 ? t('admin.longreadList.deleteInUse') : t('admin.longreadList.deleteError')); }
    finally { setDeleteBusy(false); }
  }
  const filtered = term !== '' || status !== '' || courseId !== '' || sort !== 'title';
  const counts = list?.counts;
  const option = (value: Status, key: string, fallback: string, count: number | undefined) => <option value={value}>{t(key, { defaultValue: fallback, count: count ?? 0 })}</option>;
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={[{ label: t('admin.longreadList.title', 'Longreads'), href: '/admin/longreads', isCurrent: true }]}>
      <AdminPageHeader
        eyebrow={t('admin.longreadList.eyebrow', 'Materials')}
        title={t('admin.longreadList.title', 'Longreads')}
        subtitle={t('admin.longreadList.subtitle', 'Longreads are kept in folders and plugged into courses.')}
        action={<div className="admin-table-actions" style={{ flexWrap: 'wrap' }}>
          <Button variant="secondary" type="button" onClick={() => setImporting(true)}>{t('longreadExchange.import')}</Button>
          {library.data
            ? <FolderCreateMenu canCreateFolder={canAddSubfolder(library.data.folders, library.id)} itemLabel={t('admin.longreadList.createItem', 'Longread')} onCreateFolder={() => libraryActions.current?.createFolder()} onCreateItem={() => setCreating(true)} t={t} />
            : <Button variant="primary" type="button" onClick={() => setCreating(true)}>+ {t('admin.longreadList.createItem', 'Longread')}</Button>}
        </div>}
      />
      {failed && <p className="admin-form__error" role="alert">{t('admin.longreadList.loadError', 'Unable to load the longreads.')}</p>}
      <FolderLibraryTable<LongreadListItem>
        actionsRef={libraryActions} library={library} items={list?.items ?? []} columns={columns} itemTitle={(item) => item.title}
        showFolders={!wholeLibrary && status === '' && page === 1} hideEmptyTree afterChange={() => void load()} label={t('admin.longreadList.title', 'Longreads')}
        toolbar={<div className="lr-list-filters" role="search" aria-label={t('admin.longreadList.filters')} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 12, alignItems: 'end', marginBlockEnd: 12 }}>
          <label style={{ display: 'grid', gap: 4, minWidth: 0 }}>{t('admin.longreadList.searchLabel', 'Search longreads')}
            <input type="search" value={search} maxLength={100} placeholder={t('admin.longreadList.search', 'Search')} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <label style={{ display: 'grid', gap: 4, minWidth: 0 }}>{t('admin.longreadList.filterStatus', 'State')}
            <select value={status} onChange={(event) => setStatus(event.target.value as Status)}>
              {option('', 'admin.longreadList.statusAll', 'All ({{count}})', counts?.all)}
              {option('published', 'admin.longreadList.statusPublished', 'Published ({{count}})', counts?.published)}
              {option('draft', 'admin.longreadList.statusDraft', 'Drafts ({{count}})', counts?.draft)}
            </select>
          </label>
          <label style={{ display: 'grid', gap: 4, minWidth: 0 }}>{t('admin.longreadList.filterCourse', 'Course')}
            <select value={courseId} onChange={(event) => setCourseId(event.target.value)}>
              <option value="">{t('admin.longreadList.courseAll', 'All courses')}</option>
              {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
            </select>
          </label>
          <label style={{ display: 'grid', gap: 4, minWidth: 0 }}>{t('admin.longreadList.sort', 'Sort')}
            <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
              <option value="title">{t('admin.longreadList.sortTitle', 'By title')}</option>
              <option value="updatedAt">{t('admin.longreadList.sortUpdated', 'Recently changed first')}</option>
              <option value="createdAt">{t('admin.longreadList.sortCreated', 'Newest first')}</option>
            </select>
          </label>
          {filtered && <Button variant="secondary" type="button" onClick={() => { setSearch(''); setTerm(''); setStatus(''); setCourseId(''); setSort('title'); }}>{t('admin.longreadList.resetFilters')}</Button>}
        </div>}
        footer={<Pagination page={page} pageSize={PAGE_SIZE} total={list?.total ?? 0} onPage={setPage} label={t('admin.longreadList.pagination', 'Longread pages')} prevLabel={t('admin.assessmentBuilder.list.previous')} nextLabel={t('admin.assessmentBuilder.list.next')} />}
        emptyMessage={t('admin.longreadList.empty', 'No longreads here yet.')} t={t}
      />
      {importing && <ImportLongreadDialog onClose={() => setImporting(false)} onImported={({ id }) => {
        setImporting(false); void navigate(`/admin/longreads/${encodeURIComponent(id)}`);
      }} />}
      <CreateLongreadDialog open={creating} folderId={openFolderId} onClose={() => setCreating(false)} onCreated={(created) => { setCreating(false); void navigate(`/admin/longreads/${encodeURIComponent(created.id)}`); }} />
      <ConfirmDialog open={deleting !== null} danger busy={deleteBusy} title={t('admin.longreadList.deleteTitle')} confirmLabel={t('admin.longreadList.delete')} cancelLabel={t('admin.longreadList.cancel')}
        onConfirm={() => void confirmDelete()} onCancel={() => { if (!deleteBusy) setDeleting(null); }}
        message={<>
          <p>{t('admin.longreadList.deleteMessage', { title: deleting?.title ?? '' })}</p>
          {(deleting?.courses.length ?? 0) > 0 && <p role="note">{t('admin.longreadList.deleteUsed', { courses: deleting?.courses.map((course) => course.title).join(', ') })}</p>}
          {deleteError && <p role="alert" className="admin-form__error">{deleteError}</p>}
        </>} />
      <LongreadAssignDialog longread={assigning} onClose={() => setAssigning(null)} canManageAccess={currentUser?.roles.includes('admin')} />
      <AttachToCourseDialog longread={attaching} usedCourseIds={attaching?.courses.map((course) => course.id) ?? []} onClose={() => setAttaching(null)} onAttached={() => { setAttaching(null); void load(); }} />
    </AdminPageLayout>
  );
}
