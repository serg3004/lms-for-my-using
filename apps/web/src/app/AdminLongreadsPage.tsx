import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { useOptionalSession } from '../shared/session.js';
import { AdminPageHeader, AdminPageLayout } from '../shared/adminPage.js';
import { listCourses } from '../shared/api/courses.js';
import { ApiClientError } from '../shared/apiClient.js';
import { archiveLongread, copyLongread, deleteLongread, deleteLongreadTemplate, listLongreadTemplates, listLongreads, type LongreadList, type LongreadListItem, type LongreadListQuery, type LongreadTemplates, renameLongread } from '../shared/api/longreads.js';
import { useRename } from '../features/studio/useRename.js';
import { AttachToCourseDialog } from '../features/longread-library/AttachToCourseDialog.js';
import { LongreadAssignDialog } from '../features/longread-library/LongreadAssignDialog.js';
import { ImportLongreadDialog } from '../features/longread-library/LongreadExchangeDialogs.js';
import { CreateLongreadDialog } from '../features/longread-library/CreateLongreadDialog.js';
import { SaveTemplateDialog } from '../features/longread-library/SaveTemplateDialog.js';
import { templateLanguage } from '../features/longread-library/templateLanguage.js';
import { FolderCreateMenu } from '../shared/folders/FolderCreateMenu.js'; import { TemplateCover } from '../features/longread-library/TemplateCover.js';
import { FolderLibraryTable, type FolderLibraryActions } from '../shared/folders/FolderLibraryTable.js';
import { canAddSubfolder } from '../shared/folders/folderTree.js';
import { useLibraryFolders } from '../shared/folders/useLibraryFolders.js';
import { useObjectDialogs } from '../shared/objectAccess/ObjectDialogs.js';
import { LibraryItemCard } from '../shared/libraryCards/LibraryItemCard.js';
import { ObjectCoverDialog } from '../shared/libraryCards/ObjectCoverDialog.js';
import { useObjectCovers } from '../shared/libraryCards/useObjectCovers.js';
import { PageTabs, useListView, ViewSwitch } from '../shared/libraryChrome.js';
import { Badge, Button, ConfirmDialog, MoreMenu, Pagination, Tabs, type Column } from '../shared/ui.js';
import { useFirstPageOnChange, useSettledSearch, useUrlPage, useUrlState } from '../shared/urlState.js';

const PAGE_SIZE = 50;
type Status = '' | 'published' | 'draft';
type Sort = 'title' | 'updatedAt' | 'createdAt';
/** PR 637: the tabs of the library as in the mockup; «templates» lists the templates of the organization instead of longreads. */
type Tab = 'all' | 'mine' | 'others' | 'templates' | 'archive';
const tabScope: Record<Exclude<Tab, 'templates'>, NonNullable<LongreadListQuery['scope']>> = { all: 'all', mine: 'mine', others: 'others', archive: 'archive' };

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
  const [view, setView] = useListView('longreads', 'table');
  const covers = useObjectCovers('longread');
  const [coverFor, setCoverFor] = useState<LongreadListItem | null>(null);
  const [list, setList] = useState<LongreadList | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useUrlState('q', '');
  const term = useSettledSearch(search);
  const [status, setStatus] = useUrlState<Status>('status', '');
  const [courseId, setCourseId] = useUrlState('course', '');
  const [sort, setSort] = useUrlState<Sort>('sort', 'updatedAt');
  const [tab, setTab] = useUrlState<Tab>('tab', 'all');
  const [templates, setTemplates] = useState<LongreadTemplates | null>(null), [templateFrom, setTemplateFrom] = useState('');
  const [savingTemplate, setSavingTemplate] = useState<LongreadListItem | null>(null);
  const [archiving, setArchiving] = useState<LongreadListItem | null>(null), [archiveBusy, setArchiveBusy] = useState(false);
  const [notice, setNotice] = useState<{ id: string; title: string } | null>(null), [actionError, setActionError] = useState('');
  const language = templateLanguage(i18n.language);
  const [page, setPage] = useUrlPage();
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [attaching, setAttaching] = useState<LongreadListItem | null>(null);
  const [assigning, setAssigning] = useState<LongreadListItem | null>(null);
  const [deleting, setDeleting] = useState<LongreadListItem | null>(null), [deleteBusy, setDeleteBusy] = useState(false), [deleteError, setDeleteError] = useState('');

  const libraryLoading = library.status === 'loading';
  const openFolderId = library.status === 'loaded' ? library.id : null;
  /** A search or a course filter looks through the whole library; otherwise the list is the open folder. */
  const wholeLibrary = term !== '' || courseId !== '' || tab === 'mine' || tab === 'others' || tab === 'archive';
  const folderId = !wholeLibrary && library.data ? (openFolderId ?? 'root') : undefined;

  useFirstPageOnChange([term, status, courseId, sort, folderId, tab].join('|'), setPage);
  useEffect(() => { if (tab !== 'templates') return; const controller = new AbortController(); void listLongreadTemplates(language, controller.signal).then(setTemplates).catch(() => { if (!controller.signal.aborted) setFailed(true); }); return () => controller.abort(); }, [tab, language]);
  useEffect(() => { void listCourses({ pageSize: 100 }).then((result) => setCourses(result.items.map(({ id, title }) => ({ id, title })))).catch(() => undefined); }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    const query: LongreadListQuery = { sort, page, perPage: PAGE_SIZE, scope: tabScope[tab === 'templates' ? 'all' : tab], ...(term ? { search: term } : {}), ...(status ? { status } : {}), ...(courseId ? { courseId } : {}), ...(folderId ? { folderId } : {}) };
    try {
      const result = await listLongreads(query, signal);
      if (!signal?.aborted) { setList(result); setFailed(false); }
    } catch { if (!signal?.aborted) setFailed(true); }
  }, [sort, page, term, status, courseId, folderId, tab]);
  useEffect(() => {
    if (libraryLoading || tab === 'templates') return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, libraryLoading, tab]);

  const date = (value: string) => new Date(value).toLocaleDateString(i18n.language);
  const owner = (item: LongreadListItem) => item.createdBy === currentUser?.id ? t('admin.longreadList.ownerMine') : t('admin.longreadList.ownerOrg');
  const objectDialogs = useObjectDialogs(), rename = useRename((id, title) => renameLongread(id, title), () => load());
  const rowMenu = (item: LongreadListItem) => (
    <MoreMenu label={t('admin.longreadList.moreActions', { title: item.title })}>
        <a role="menuitem" href={`/admin/longreads/${encodeURIComponent(item.id)}/analytics`}>{t('longreadAnalytics.open')}</a>
        {item.published && !item.archived && <button type="button" role="menuitem" onClick={() => setAssigning(item)}>{t('admin.longreadAssign.open')}</button>}
        {!item.archived && <button type="button" role="menuitem" onClick={() => setAttaching(item)}>{t('admin.longreadList.attach', 'Use in course')}</button>}
        <button type="button" role="menuitem" onClick={() => void copy(item)}>{t('admin.longreadList.copy')}</button>
        {objectDialogs.menuItems('longread', item.id, item.title)}{rename.menuItem(item.id, item.title)}
        <button type="button" role="menuitem" onClick={() => setCoverFor(item)}>{t('libraryCards.cover.menu', 'Cover…')}</button>
        <button type="button" role="menuitem" onClick={() => setSavingTemplate(item)}>{t('longreadTemplates.saveTitle')}</button>
        {item.archived
          ? <button type="button" role="menuitem" onClick={() => void toggleArchive(item, false)}>{t('admin.longreadList.restore')}</button>
          : <button type="button" role="menuitem" onClick={() => setArchiving(item)}>{t('admin.longreadList.archive')}</button>}
        <button type="button" role="menuitem" aria-label={t('admin.longreadList.deleteItem', { title: item.title })} onClick={() => { setDeleteError(''); setDeleting(item); }}>{t('admin.longreadList.delete')}</button>
      </MoreMenu>
  );
  const renderCard = (item: LongreadListItem) => (
    <LibraryItemCard href={`/admin/longreads/${encodeURIComponent(item.id)}`} title={item.title} cover={covers.look(item.id)}
      status={item.archived ? t('admin.longreadList.archived') : item.published ? t('admin.longreadList.published', 'Published') : t('admin.longreadList.draft', 'Draft')}
      menu={rowMenu(item)} text={item.courses.length ? item.courses.map((course) => course.title).join(', ') : t('admin.longreadList.notUsed', 'Not used in a course')}
      left={`${t('admin.longreadList.colReaders')}: ${item.readers}`} right={<time dateTime={item.updatedAt}>{date(item.updatedAt)}</time>} />
  );
  const columns: Column<LongreadListItem>[] = [
    { key: 'title', priority: 'primary', label: t('admin.longreadList.colTitle', 'Title'), render: (item) => <div style={{ minWidth: 0 }}>
      <a href={`/admin/longreads/${encodeURIComponent(item.id)}`}>{item.title}</a>
      <small style={{ display: 'block', color: 'var(--color-text-muted)' }}>{owner(item)} · {item.version ? t('admin.longreadList.version', { number: item.version }) : t('admin.longreadList.noVersion')}</small>
    </div> },
    { key: 'status', priority: 'secondary', label: t('admin.longreadList.colStatus', 'State'), render: (item) => item.archived
      ? <Badge variant="draft">{t('admin.longreadList.archived')}</Badge>
      : <Badge variant={item.published ? 'published' : 'draft'}>{item.published ? t('admin.longreadList.published', 'Published') : t('admin.longreadList.draft', 'Draft')}</Badge> },
    { key: 'courses', priority: 'secondary', label: t('admin.longreadList.colWhere', 'Where used'), render: (item) => item.courses.length > 0
      ? <span title={item.courses.map((course) => course.title).join(', ')}>{item.courses.length === 1 ? item.courses[0]!.title : t('admin.longreadList.coursesCount', { count: item.courses.length })}</span>
      : <span style={{ color: 'var(--color-text-muted)' }}>{t('admin.longreadList.notUsed', 'Not used in a course')}</span> },
    { key: 'readers', priority: 'secondary', label: t('admin.longreadList.colReaders'), align: 'end', render: (item) => item.readers },
    { key: 'completed', priority: 'secondary', label: t('admin.longreadList.colCompleted'), align: 'end', render: (item) => item.readers ? `${Math.round((item.completed / item.readers) * 100)}%` : '—' },
    { key: 'updated', priority: 'secondary', label: t('admin.longreadList.colUpdated', 'Changed'), render: (item) => <span style={{ whiteSpace: 'nowrap', color: 'var(--color-text-muted)' }}>{date(item.updatedAt)}</span> },
    /** The folder rows put their actions menu here; a longread row has «Open» and the «⋯» menu of the mockup. */
    { key: 'actions', priority: 'secondary', label: t('admin.longreadList.colActions'), render: (item) => <div className="td-actions" style={{ display: 'flex', gap: 4, justifyContent: 'flex-end', alignItems: 'center', whiteSpace: 'nowrap' }}>
      <a className="ds-button ds-button--secondary ds-button--sm" href={`/admin/longreads/${encodeURIComponent(item.id)}`}>{t('admin.longreadList.open')}</a>
      {rowMenu(item)}
    </div> },
  ];

  async function copy(item: LongreadListItem) {
    setActionError(''); setNotice(null);
    try { const created = await copyLongread(item.id, t('admin.longreadList.copyTitle', { title: item.title }).slice(0, 200)); setNotice(created); void load(); }
    catch { setActionError(t('admin.longreadList.copyError')); }
  }
  async function toggleArchive(item: LongreadListItem, archived: boolean) {
    setActionError(''); setArchiveBusy(true);
    try { await archiveLongread(item.id, archived); setArchiving(null); void load(); }
    catch { setActionError(t('admin.longreadList.archiveError')); }
    finally { setArchiveBusy(false); }
  }
  async function removeTemplate(id: string) {
    try { await deleteLongreadTemplate(id); setTemplates((current) => current && { ...current, organization: current.organization.filter((item) => item.id !== id) }); }
    catch { setActionError(t('admin.longreadList.templateDeleteError')); }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true); setDeleteError('');
    try { await deleteLongread(deleting.id); setDeleting(null); void load(); }
    catch (cause) { setDeleteError(cause instanceof ApiClientError && cause.status === 409 ? t('admin.longreadList.deleteInUse') : t('admin.longreadList.deleteError')); }
    finally { setDeleteBusy(false); }
  }
  const tabStrip = <Tabs label={t('admin.longreadList.tabsLabel')} idPrefix="lr-library" value={tab} onChange={(key) => setTab(key as Tab)}
    tabs={(['all', 'mine', 'others', 'templates', 'archive'] as Tab[]).map((key) => ({ key, label: t(`admin.longreadList.tab_${key}`) }))} />;
  const filtered = term !== '' || status !== '' || courseId !== '' || sort !== 'updatedAt';
  const counts = list?.counts;
  const option = (value: Status, key: string, fallback: string, count: number | undefined) => <option value={value}>{t(key, { defaultValue: fallback, count: count ?? 0 })}</option>;
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={[{ label: t('admin.longreadList.title', 'Longreads'), href: '/admin/longreads', isCurrent: true }]}>
      <PageTabs items={[{ href: '/admin/longreads', label: t('admin.longreadList.tabs.library', 'Longreads'), current: true }, { href: '/admin/longreads/analytics', label: t('admin.longreadList.tabs.analytics', 'Analytics') }]} />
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
      {actionError && <p className="admin-form__error" role="alert">{actionError}</p>}
      {notice && <p role="status">{t('admin.longreadList.copyDone', { title: notice.title })} <a href={`/admin/longreads/${encodeURIComponent(notice.id)}`}>{t('admin.longreadList.open')}</a></p>}
      {tab === 'templates' ? <div id="lr-library-panel" role="tabpanel">
        {tabStrip}
        {templates === null ? <p role="status">{t('admin.longreadList.templatesLoading')}</p> : [...templates.organization].length === 0 && templates.builtIn.length === 0 ? <p>{t('admin.longreadList.templatesEmpty')}</p>
          : <table className="admin-table"><thead><tr><th>{t('admin.longreadList.colTitle')}</th><th>{t('admin.longreadList.templateColChapters')}</th><th>{t('admin.longreadList.templateColKind')}</th><th /></tr></thead><tbody>
            {[...templates.builtIn.map((item) => ({ ...item, own: false, canDelete: false })), ...templates.organization.map((item) => ({ ...item, own: true }))].map((item) => <tr key={item.id}>
              <td><div style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}><TemplateCover {...('art' in item ? item : {})} /><span><strong>{item.name}</strong>{item.description && <small style={{ display: 'block', color: 'var(--color-text-muted)' }}>{item.description}</small>}</span></div></td>
              <td>{item.chapterCount}</td><td>{item.own ? t('admin.longreadList.templateOwnKind') : t('admin.longreadList.templateBuiltIn')}</td>
              <td style={{ textAlign: 'end', whiteSpace: 'nowrap' }}>
                <Button variant="secondary" size="sm" type="button" onClick={() => { setTemplateFrom(item.id); setCreating(true); }}>{t('admin.longreadList.createFromTemplate')}</Button>
                {item.canDelete && <Button variant="ghost" size="sm" type="button" onClick={() => void removeTemplate(item.id)}>{t('admin.longreadList.templateDelete')}</Button>}
              </td></tr>)}
          </tbody></table>}
      </div> : <div id="lr-library-panel" role="tabpanel" aria-labelledby={`lr-library-tab-${tab}`}><FolderLibraryTable<LongreadListItem>
        actionsRef={libraryActions} library={library} items={list?.items ?? []} columns={columns} itemTitle={(item) => item.title} view={view} renderCard={renderCard}
        showFolders={!wholeLibrary && status === '' && page === 1} afterChange={() => void load()} label={t('admin.longreadList.title', 'Longreads')}
        toolbar={<>{tabStrip}
        <div className="lr-list-filters" role="search" aria-label={t('admin.longreadList.filters')} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 12, alignItems: 'end', marginBlockEnd: 12 }}>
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
          {filtered && <Button variant="secondary" type="button" onClick={() => { setSearch(''); setStatus(''); setCourseId(''); setSort('updatedAt'); }}>{t('admin.longreadList.resetFilters')}</Button>}
          <ViewSwitch onChange={setView} value={view} />
        </div></>}
        footer={<Pagination page={page} pageSize={PAGE_SIZE} total={list?.total ?? 0} onPage={setPage} label={t('admin.longreadList.pagination', 'Longread pages')} prevLabel={t('admin.assessmentBuilder.list.previous')} nextLabel={t('admin.assessmentBuilder.list.next')} />}
        emptyMessage={tab === 'archive' ? t('admin.longreadList.archiveEmpty') : t('admin.longreadList.empty', 'No longreads here yet.')} t={t}
      /></div>}
      {importing && <ImportLongreadDialog onClose={() => setImporting(false)} onImported={({ id }) => {
        setImporting(false); void navigate(`/admin/longreads/${encodeURIComponent(id)}`);
      }} />}
      <CreateLongreadDialog open={creating} folderId={openFolderId} initialTemplateId={templateFrom} onClose={() => { setCreating(false); setTemplateFrom(''); }} onCreated={(created) => { setCreating(false); void navigate(`/admin/longreads/${encodeURIComponent(created.id)}`); }} />
      <ConfirmDialog open={deleting !== null} danger busy={deleteBusy} title={t('admin.longreadList.deleteTitle')} confirmLabel={t('admin.longreadList.delete')} cancelLabel={t('admin.longreadList.cancel')}
        onConfirm={() => void confirmDelete()} onCancel={() => { if (!deleteBusy) setDeleting(null); }}
        message={<>
          <p>{t('admin.longreadList.deleteMessage', { title: deleting?.title ?? '' })}</p>
          {(deleting?.courses.length ?? 0) > 0 && <p role="note">{t('admin.longreadList.deleteUsed', { courses: deleting?.courses.map((course) => course.title).join(', ') })}</p>}
          {deleteError && <p role="alert" className="admin-form__error">{deleteError}</p>}
        </>} />
      <ConfirmDialog open={archiving !== null} busy={archiveBusy} title={t('admin.longreadList.archiveTitle')} confirmLabel={t('admin.longreadList.archive')} cancelLabel={t('admin.longreadList.cancel')}
        onConfirm={() => { if (archiving) void toggleArchive(archiving, true); }} onCancel={() => { if (!archiveBusy) setArchiving(null); }}
        message={<p>{t('admin.longreadList.archiveMessage', { title: archiving?.title ?? '' })}</p>} />
      {savingTemplate && <SaveTemplateDialog longreadId={savingTemplate.id} defaultName={savingTemplate.title} onClose={() => setSavingTemplate(null)} />}
      <LongreadAssignDialog longread={assigning} onClose={() => setAssigning(null)} canManageAccess={currentUser?.roles.includes('admin')} />
      <AttachToCourseDialog longread={attaching} usedCourseIds={attaching?.courses.map((course) => course.id) ?? []} onClose={() => setAttaching(null)} onAttached={() => { setAttaching(null); void load(); }} />
      {coverFor && <ObjectCoverDialog title={coverFor.title} current={covers.look(coverFor.id)} onSave={(cover) => covers.save(coverFor.id, cover)} onClose={() => setCoverFor(null)} />}
      {objectDialogs.node}{rename.node}
    </AdminPageLayout>
  );
}
