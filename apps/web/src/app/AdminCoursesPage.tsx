import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CoverWindow } from '../features/course-cover/CoverWindow.js';
import { CourseDrawer } from '../features/course-cover/CourseDrawer.js';
import { AdminPageHeader, AdminPageLayout, ConfirmDialog, type AdminNavItem } from '../shared/adminPage.js';
import { createCourse, deleteCourse, listCourses, setCourseStatus } from '../shared/api/courses.js';
import { createLesson, listLessons } from '../shared/api/lessons.js';
import type { PaginatedResponse } from '../shared/api/types.js';
import { FolderCreateMenu } from '../shared/folders/FolderCreateMenu.js';
import { FolderLibraryTable, type FolderLibraryActions } from '../shared/folders/FolderLibraryTable.js';
import { canAddSubfolder } from '../shared/folders/folderTree.js';
import { useLibraryFolders } from '../shared/folders/useLibraryFolders.js';
import { KpiFilters, PageTabs, useListView, ViewSwitch } from '../shared/libraryChrome.js';
import { useToast } from '../shared/learning.js';
import { renderLoadGate } from '../shared/listPage.js';
import { useObjectDialogs } from '../shared/objectAccess/ObjectDialogs.js';
import { useSession } from '../shared/session.js';
import { Button, DataTable, MoreMenu, Pagination, SearchInput } from '../shared/ui.js';
import { pageValue, urlPage, urlValue, useUrlParams } from '../shared/urlState.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { CourseCreateWindow } from './admin-courses/CourseCreateWindow.js';
import { CourseCard, courseColumns } from './admin-courses/CourseViews.js';
import { slugifyTitle } from './admin-courses/helpers.js';
import { OrganizationLongreadSettings, useOrganizationLongreads } from '../features/longread-settings/OrganizationLongreadSettings.js';
import { InstructorsDialog } from './admin-courses/InstructorsDialog.js';
import type { AdminCourseSummary, CourseSort, CourseStatus } from './admin-courses/types.js';

type AdminCoursesData = { courses: AdminCourseSummary[]; total: number; pageSize: number };

export function AdminCoursesPage() {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  // The page, the search, the status and the sort live in the address: «Back» and a reload return to the same list.
  const [urlParams, patchUrl] = useUrlParams();
  const page = urlPage(urlParams);
  const setPage = (next: number) => patchUrl({ page: pageValue(next) });
  const search = urlParams.get('search') ?? '';
  const setSearch = (next: string) => patchUrl({ search: next, page: null });
  const statusFilter = urlValue<'all' | CourseStatus>(urlParams, 'status', 'all', ['all', 'draft', 'published', 'archived']);
  const setStatusFilter = (next: 'all' | CourseStatus) => patchUrl({ status: next === 'all' ? null : next, page: null });
  const sort = urlValue<CourseSort>(urlParams, 'sort', 'newest', ['newest', 'name', 'completion', 'students']);
  const setSort = (next: CourseSort) => patchUrl({ sort: next === 'newest' ? null : next });
  const [showCreate, setShowCreate] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [view, setView] = useListView('courses');
  // PR 581: folders of the course list. Without access (or when they fail to load) the plain list stays.
  const library = useLibraryFolders('course');
  const libraryActions = useRef<FolderLibraryActions>(null);
  const folderFilter = library.status === 'loaded' ? library.id ?? 'root' : library.status === 'loading' ? 'root' : undefined;

  const [instructorsCourse, setInstructorsCourse] = useState<AdminCourseSummary | null>(null);

  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin'), href: '/admin' },
    { label: t('admin.courses.title', 'Courses'), href: '/admin/courses', isCurrent: true },
  ];

  const { state: pageState, reload: loadData } = useAsyncData<AdminCoursesData>(
    async () => {
      const result = await (listCourses({ page, pageSize: 20, stats: '1', ...(folderFilter ? { folderId: folderFilter } : {}) }) as Promise<PaginatedResponse<AdminCourseSummary>>);
      return { courses: result.items, total: result.total, pageSize: result.pageSize };
    },
    [page, t, folderFilter],
    {
      unauthenticated: t('admin.courses.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.courses.loadError', 'Unable to load courses. Try again later.'),
    },
  );
  // Another folder starts from its first page.
  const firstFolder = useRef(true);
  useEffect(() => {
    if (firstFolder.current) { firstFolder.current = false; return; }
    patchUrl({ page: null });
  }, [folderFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [coverCourse, setCoverCourse] = useState<AdminCourseSummary | null>(null);
  const toast = useToast();

  async function handleDelete() {
    if (!deletingId) return;
    try {
      await deleteCourse(deletingId);
      setDeletingId(null);
      void loadData();
      void library.reload();
    } catch {
      setDeletingId(null);
    }
  }

  async function changeStatus(course: AdminCourseSummary, status: 'draft' | 'published' | 'archived') {
    try {
      await setCourseStatus(course.id, status);
      toast.show(t('learn.courses.statusChanged'));
      void loadData();
    } catch { toast.show(t('learn.courses.actionError'), 'error'); }
  }

  async function duplicateCourse(course: AdminCourseSummary) {
    try {
      const slug = `${slugifyTitle(course.title) || 'course'}-copy-${Math.random().toString(36).slice(2, 6)}`;
      const copy = await createCourse({
        organizationId: currentUser!.organizationId, title: `${course.title}${t('learn.courses.copySuffix')}`.slice(0, 200), slug,
        ...(course.description ? { description: course.description } : {}), status: 'draft', color: course.color ?? null, coverIcon: course.coverIcon ?? null,
        ...(course.folderId ? { folderId: course.folderId } : {}),
      });
      const lessons = await listLessons(course.id);
      for (const lesson of lessons) {
        await createLesson(copy.id, {
          organizationId: currentUser!.organizationId, title: lesson.title, slug: lesson.slug, type: lesson.type, status: 'draft', order: lesson.order,
          ...(lesson.description ? { description: lesson.description } : {}), ...(lesson.durationMinutes ? { durationMinutes: lesson.durationMinutes } : {}),
        });
      }
      toast.show(t('learn.courses.duplicated'));
      void loadData();
      void library.reload();
    } catch { toast.show(t('learn.courses.actionError'), 'error'); }
  }

  const objectDialogs = useObjectDialogs();
  const longreads = useOrganizationLongreads();
  if (pageState.status !== 'loaded') {
    return renderLoadGate(pageState, t, { title: t('admin.courses.title', 'Courses'), loadingMessage: t('admin.courses.loading', 'Loading courses...') });
  }

  const { courses } = pageState.data;
  const published = courses.filter((c) => c.status === 'published').length;
  const draft = courses.filter((c) => c.status === 'draft').length;
  const archived = courses.filter((c) => c.status === 'archived').length;
  const deletingCourse = courses.find((c) => c.id === deletingId);

  const filteredCourses = courses.filter((course) => {
    const matchesSearch = !search.trim() || course.title.toLowerCase().includes(search.trim().toLowerCase());
    const matchesStatus = statusFilter === 'all' || course.status === statusFilter;
    return matchesSearch && matchesStatus;
  }).sort((a, b) => sort === 'name' ? a.title.localeCompare(b.title)
    : sort === 'completion' ? (b.stats?.completionPercent ?? 0) - (a.stats?.completionPercent ?? 0)
    : sort === 'students' ? (b.stats?.assigned ?? 0) - (a.stats?.assigned ?? 0)
    : b.createdAt.localeCompare(a.createdAt));

  const courseMenu = (course: AdminCourseSummary) => (
    <MoreMenu label={t('admin.courses.cardActions', 'Actions: {{title}}', { title: course.title })}>
      <button onClick={() => setDrawerId(course.id)} role="menuitem" type="button">{t('learn.courses.menuOpen')}</button>
      <button onClick={() => window.location.assign(`/admin/courses/${course.id}`)} role="menuitem" type="button">{t('common.edit', 'Edit')}</button>
      <button onClick={() => setInstructorsCourse(course)} role="menuitem" type="button">{t('admin.courses.instructors', 'Instructors')}</button>
      <button onClick={() => window.location.assign('/admin/assignments')} role="menuitem" type="button">{t('learn.courses.menuAssign')}</button>
      <button onClick={() => void duplicateCourse(course)} role="menuitem" type="button">{t('learn.courses.menuDuplicate')}</button>
      <button onClick={() => libraryActions.current?.moveItems([course.id])} role="menuitem" type="button">{t('learn.menuMoveFolder')}</button>
      <button onClick={() => setCoverCourse(course)} role="menuitem" type="button">{t('learn.courses.menuCover')}</button>
      {objectDialogs.menuItems('course', course.id, course.title)}
      {course.status === 'published'
        ? <button onClick={() => void changeStatus(course, 'draft')} role="menuitem" type="button">{t('learn.courses.menuDraft')}</button>
        : <button onClick={() => void changeStatus(course, 'published')} role="menuitem" type="button">{t('learn.courses.menuPublish')}</button>}
      {course.status !== 'archived' ? <button onClick={() => void changeStatus(course, 'archived')} role="menuitem" type="button">{t('learn.courses.menuArchive')}</button> : null}
      <button className="ds-menu__danger" onClick={() => setDeletingId(course.id)} role="menuitem" type="button">{t('learn.courses.menuDelete')}</button>
    </MoreMenu>
  );
  const columns = courseColumns(t, { menu: courseMenu, onQuickView: (course) => setDrawerId(course.id), onInstructors: setInstructorsCourse, onDelete: (course) => setDeletingId(course.id) });

  return (
    <AdminPageLayout
      brandLabel={t('admin.navLink', 'Admin')}
      sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}
      navItems={navItems}
    >
      <div className="hd-page lr-page">
      <PageTabs items={[{ href: '/admin/courses', label: t('admin.courses.tabs.courses'), current: true }, { href: '/admin/results/courses', label: t('admin.courses.tabs.analytics') }]} />
      <AdminPageHeader
        eyebrow={t('admin.courses.eyebrow', 'Learning content')}
        title={t('admin.courses.title', 'Courses')}
        subtitle={t('admin.courses.subtitle', 'Create and manage courses for your organization.')}
        action={library.data
          ? <FolderCreateMenu canCreateFolder={canAddSubfolder(library.data.folders, library.id)} itemLabel={t('admin.courses.createMenu.course', 'Course')} onCreateFolder={() => libraryActions.current?.createFolder()} onCreateItem={() => setShowCreate(true)} t={t} />
          : <Button variant="primary" onClick={() => setShowCreate(true)} type="button">
            + {t('admin.courses.create', 'Create course')}
          </Button>}
      />

      <KpiFilters
        items={[
          { key: 'all', value: courses.length, label: t('admin.courses.stats.total', 'Total courses') },
          { key: 'published', value: published, label: t('admin.courses.stats.published', 'Published'), hint: draft > 0 ? `${draft} в черновике` : undefined },
          { key: 'draft', value: draft, label: t('admin.courses.stats.draft', 'Draft') },
          { key: 'archived', value: archived, label: t('admin.courses.stats.archived', 'Archived') },
        ]}
        label={t('admin.courses.col.status', 'Status')}
        onChange={setStatusFilter}
        value={statusFilter}
      />

      <div className="lib-toolbar">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('admin.courses.searchPlaceholder', 'Search courses...')}
        />
        <select aria-label={t('common.lib.sort')} className="lib-select" onChange={(e) => setSort(e.target.value as typeof sort)} value={sort}>
          <option value="newest">{t('common.lib.newest')}</option>
          <option value="name">{t('common.lib.byName')}</option>
          <option value="completion">{t('learn.courses.byCompletion')}</option>
          <option value="students">{t('learn.courses.byStudents')}</option>
        </select>
        <select aria-label={t('admin.courses.col.status', 'Status')} className="lib-select lib-select--status" onChange={(e) => setStatusFilter(e.target.value as 'all' | CourseStatus)} value={statusFilter}>
          <option value="all">{t('admin.courses.allStatuses', 'All statuses')}</option>
          <option value="published">{t('admin.courses.status.published', 'Published')}</option>
          <option value="draft">{t('admin.courses.status.draft', 'Draft')}</option>
          <option value="archived">{t('admin.courses.status.archived', 'Archived')}</option>
        </select>
        <ViewSwitch onChange={setView} value={view} />
      </div>

      {library.data ? (
        <FolderLibraryTable<AdminCourseSummary>
          actionsRef={libraryActions} library={library} items={filteredCourses} columns={columns}
          itemTitle={(course) => course.title} view={view} renderCard={(course) => <CourseCard course={course} menu={courseMenu(course)} t={t} />} plainFolders showFolders={page === 1 && !search.trim() && statusFilter === 'all'}
          afterChange={() => void loadData()} label={t('admin.courses.title', 'Courses')}
          emptyMessage={t('admin.courses.empty', 'No courses yet. Create your first course.')} t={t}
          footer={<Pagination page={page} pageSize={pageState.data.pageSize} total={pageState.data.total} onPage={setPage} />}
        />
      ) : (
        <>
          <DataTable
            label={t('admin.courses.title', 'Courses')}
            columns={columns}
            rows={filteredCourses}
            keyExtractor={(c) => c.id}
            responsiveDetails={{ label: t('courses.details'), expandLabel: (c) => `${t('courses.details')}: ${c.title}`, collapseLabel: (c) => `${t('courses.details')}: ${c.title}` }}
            emptyMessage={t('admin.courses.empty', 'No courses yet. Create your first course.')}
          />
          <Pagination page={page} pageSize={pageState.data.pageSize} total={pageState.data.total} onPage={setPage} />
        </>
      )}

      <details className="lib-settings" open>
        <summary>{t('admin.courses.longreadSettings', 'Longread settings')}</summary>
        <OrganizationLongreadSettings feature={longreads} />
      </details>
      </div>

      <CourseCreateWindow
        folderId={library.status === 'loaded' ? library.id ?? null : null}
        onClose={() => setShowCreate(false)}
        onCreated={() => { setShowCreate(false); void loadData(); void library.reload(); }}
        open={showCreate}
        organizationId={currentUser!.organizationId}
      />
      <InstructorsDialog course={instructorsCourse} onClose={() => setInstructorsCourse(null)} />

      <ConfirmDialog
        open={deletingId !== null}
        title={t('learn.courses.deleteTitle', { title: deletingCourse?.title ?? '' })}
        message={t('learn.courses.deleteText')}
        confirmLabel={t('common.delete', 'Delete')}
        cancelLabel={t('common.cancel', 'Cancel')}
        variant="danger"
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeletingId(null)}
      />
      <CourseDrawer courseId={drawerId} onClose={() => setDrawerId(null)} />
      {coverCourse ? <CoverWindow course={coverCourse} onClose={() => setCoverCourse(null)} onSaved={() => { setCoverCourse(null); toast.show(t('learn.courses.coverSaved')); void loadData(); }} /> : null}
      {toast.node}
      {objectDialogs.node}
    </AdminPageLayout>
  );
}
