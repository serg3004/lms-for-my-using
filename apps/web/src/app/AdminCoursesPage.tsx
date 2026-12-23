import { useEffect, useRef, useState } from 'react';
import { pageValue, urlPage, urlValue, useUrlParams } from '../shared/urlState.js';
import { plainText } from '../shared/RichText.js';
import { RichTextField } from '../shared/RichTextField.js';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../shared/formatDate.js';

import { ApiClientError } from '../shared/apiClient.js';
import { useSession } from '../shared/session.js';
import { clearFieldError, hasValidationErrors, validateRequiredFields, type FormValidationErrors } from '../shared/formValidation.js';
import { AdminPageHeader, AdminPageLayout, ConfirmDialog, FormField, type AdminNavItem } from '../shared/adminPage.js';
import { Badge, Button, DataTable, MoreMenu, Pagination, PageState, SearchInput, type Column } from '../shared/ui.js';
import type { PaginatedResponse, UserSummary } from '../shared/api/types.js';
import { apiRequest } from '../shared/apiClient.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import {
  addCourseInstructor,
  createCourse,
  deleteCourse,
  listCourseInstructors,
  listCourses,
  removeCourseInstructor,
  type CourseInstructor,
} from '../shared/api/courses.js';
import { formatUserName, usersAvailableToAdd } from './admin-courses/model.js';
import { useObjectDialogs } from '../shared/objectAccess/ObjectDialogs.js';
import { FolderCreateMenu } from '../shared/folders/FolderCreateMenu.js';
import { FolderLibraryTable, type FolderLibraryActions } from '../shared/folders/FolderLibraryTable.js';
import { canAddSubfolder } from '../shared/folders/folderTree.js';
import { useLibraryFolders } from '../shared/folders/useLibraryFolders.js';
import { CourseCover, CourseCoverPicker } from '../features/course-cover/CourseCover.js';
import { CourseDrawer } from '../features/course-cover/CourseDrawer.js';
import { KpiFilters, PageTabs, useListView, ViewSwitch } from '../shared/libraryChrome.js';
import { LineIcon } from '../shared/lineIcons.js';
import { OrganizationLongreadSettings, useOrganizationLongreads } from '../features/longread-settings/OrganizationLongreadSettings.js';

type CourseStatus = 'draft' | 'published' | 'archived';

type AdminCourseSummary = {
  id: string;
  organizationId: string;
  title: string;
  slug: string;
  description: string | null;
  status: CourseStatus;
  createdAt: string;
  updatedAt: string;
  folderId?: string | null;
  color?: string | null;
  coverIcon?: string | null;
  _count: { lessons: number };
};

type AdminCoursesData = { courses: AdminCourseSummary[]; total: number; pageSize: number };

type CreateFormState = { status: 'idle' } | { status: 'submitting' } | { status: 'error'; message: string };

function slugifyTitle(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function statusToBadgeVariant(status: CourseStatus) {
  if (status === 'published') return 'published' as const;
  if (status === 'archived') return 'neutral' as const;
  return 'draft' as const;
}

function formatRelativeDate(value: string): string {
  const diff = Date.now() - new Date(value).getTime();
  const days = Math.floor(diff / 86_400_000);
  if (days === 0) return 'Сегодня';
  if (days === 1) return '1 день назад';
  if (days < 7) return `${days} дн. назад`;
  if (days < 14) return '1 нед. назад';
  if (days < 30) return `${Math.floor(days / 7)} нед. назад`;
  return formatDate(value);
}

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
  const sort = urlValue<'newest' | 'oldest' | 'name'>(urlParams, 'sort', 'newest', ['newest', 'oldest', 'name']);
  const setSort = (next: 'newest' | 'oldest' | 'name') => patchUrl({ sort: next === 'newest' ? null : next });
  const [showCreate, setShowCreate] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formState, setFormState] = useState<CreateFormState>({ status: 'idle' });
  const [createErrors, setCreateErrors] = useState<FormValidationErrors<'title'>>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [view, setView] = useListView('courses');
  const dialogRef = useRef<HTMLDialogElement>(null);
  // PR 581: folders of the course list. Without access (or when they fail to load) the plain list stays.
  const library = useLibraryFolders('course');
  const libraryActions = useRef<FolderLibraryActions>(null);
  const folderFilter = library.status === 'loaded' ? library.id ?? 'root' : library.status === 'loading' ? 'root' : undefined;

  const instructorsDialogRef = useRef<HTMLDialogElement>(null);
  const [instructorsCourse, setInstructorsCourse] = useState<AdminCourseSummary | null>(null);
  const [orgUsers, setOrgUsers] = useState<UserSummary[]>([]);
  const [courseInstructors, setCourseInstructors] = useState<CourseInstructor[]>([]);
  const [instructorsState, setInstructorsState] = useState<{ status: 'idle' | 'loading' | 'error'; message?: string }>({
    status: 'idle',
  });
  const [addInstructorId, setAddInstructorId] = useState('');

  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin'), href: '/admin' },
    { label: t('admin.courses.title', 'Courses'), href: '/admin/courses', isCurrent: true },
  ];

  const { state: pageState, reload: loadData } = useAsyncData<AdminCoursesData>(
    async () => {
      const result = await (listCourses({ page, pageSize: 20, ...(folderFilter ? { folderId: folderFilter } : {}) }) as Promise<PaginatedResponse<AdminCourseSummary>>);
      return { courses: result.items, total: result.total, pageSize: result.pageSize };
    },
    [page, t, folderFilter],
    {
      unauthenticated: t('admin.courses.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.courses.loadError', 'Unable to load courses. Try again later.'),
    },
  );
  const longreads = useOrganizationLongreads();
  // Another folder starts from its first page.
  const firstFolder = useRef(true);
  useEffect(() => {
    if (firstFolder.current) { firstFolder.current = false; return; }
    patchUrl({ page: null });
  }, [folderFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (showCreate) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [showCreate]);

  function openCreate() {
    setFormTitle('');
    setNewCover({ color: null, coverIcon: null });
    setFormDescription('');
    setFormState({ status: 'idle' });
    setCreateErrors({});
    setShowCreate(true);
  }

  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [newCover, setNewCover] = useState<{ color: string | null; coverIcon: string | null }>({ color: null, coverIcon: null });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (pageState.status !== 'loaded') return;

    const title = formTitle.trim();
    const nextErrors = validateRequiredFields([
      { name: 'title', value: title, message: t('admin.courses.titleRequired', 'Course title is required') },
    ]);
    setCreateErrors(nextErrors);
    if (hasValidationErrors(nextErrors)) return;

    const slug = slugifyTitle(title);
    if (!slug) {
      setCreateErrors({ title: t('admin.courses.invalidTitle', 'Enter a title using letters or numbers.') });
      return;
    }

    setFormState({ status: 'submitting' });
    try {
      await createCourse({
        organizationId: currentUser!.organizationId,
        title,
        slug,
        description: formDescription.trim() || undefined,
        status: 'draft',
        ...(newCover.color ? { color: newCover.color } : {}),
        ...(newCover.coverIcon ? { coverIcon: newCover.coverIcon } : {}),
        ...(library.status === 'loaded' && library.id ? { folderId: library.id } : {}),
      });
      setShowCreate(false);
      void loadData();
      void library.reload();
    } catch (error) {
      const message =
        error instanceof ApiClientError && error.status === 409
          ? t('admin.courses.courseExists', 'A course with this title already exists.')
          : error instanceof ApiClientError
            ? error.message
            : t('admin.courses.saveError', 'Failed to create course. Try again.');
      setFormState({ status: 'error', message });
    }
  }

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

  async function openInstructorsDialog(course: AdminCourseSummary) {
    setInstructorsCourse(course);
    setAddInstructorId('');
    setInstructorsState({ status: 'loading' });
    instructorsDialogRef.current?.showModal();

    try {
      const [users, instructors] = await Promise.all([
        orgUsers.length > 0 ? orgUsers : apiRequest<PaginatedResponse<UserSummary>>('/users?pageSize=200').then((res) => res.items),
        listCourseInstructors(course.id),
      ]);
      setOrgUsers(users);
      setCourseInstructors(instructors);
      setInstructorsState({ status: 'idle' });
    } catch {
      setInstructorsState({
        status: 'error',
        message: t('admin.courses.instructorsLoadError', 'Unable to load course instructors.'),
      });
    }
  }

  function closeInstructorsDialog() {
    instructorsDialogRef.current?.close();
    setInstructorsCourse(null);
  }

  async function handleAddInstructor() {
    if (!instructorsCourse || !addInstructorId) return;
    try {
      const instructors = await addCourseInstructor(instructorsCourse.id, addInstructorId);
      setCourseInstructors(instructors);
      setAddInstructorId('');
    } catch {
      setInstructorsState({ status: 'error', message: t('admin.courses.saveError', 'Failed to create course. Try again.') });
    }
  }

  async function handleRemoveInstructor(instructorId: string) {
    if (!instructorsCourse) return;
    try {
      const instructors = await removeCourseInstructor(instructorsCourse.id, instructorId);
      setCourseInstructors(instructors);
    } catch {
      setInstructorsState({ status: 'error', message: t('admin.courses.saveError', 'Failed to create course. Try again.') });
    }
  }

  const objectDialogs = useObjectDialogs();
  if (pageState.status === 'loading') {
    return (
      <main className="admin-state">
        <PageState message={t('admin.courses.loading', 'Loading courses...')} variant="loading" />
      </main>
    );
  }

  if (pageState.status === 'unauthenticated') {
    return (
      <main className="admin-state">
        <PageState
          title={t('admin.courses.title', 'Courses')}
          message={pageState.message}
          variant="error"
          action={<a href="/login">{t('login.navLink')}</a>}
        />
      </main>
    );
  }

  if (pageState.status === 'error' || pageState.status === 'notFound') {
    return (
      <main className="admin-state">
        <PageState title={t('admin.courses.title', 'Courses')} message={pageState.message} variant="error" />
      </main>
    );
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
  }).sort((a, b) => sort === 'name' ? a.title.localeCompare(b.title) : sort === 'oldest' ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt));

  const renderCourseCard = (course: AdminCourseSummary) => (
    <article className="course-card">
      <a className="course-card__cover-link" href={`/admin/courses/${course.id}`} aria-label={course.title}>
        <CourseCover color={course.color} icon={course.coverIcon} height={110} large />
      </a>
      <span className={`course-card__status course-card__status--${course.status}`}>
        {course.status === 'published' ? t('admin.courses.status.published', 'Published')
          : course.status === 'archived' ? t('admin.courses.status.archived', 'Archived')
          : t('admin.courses.status.draft', 'Draft')}
      </span>
      <div className="course-card__menu">
        <MoreMenu label={t('admin.courses.cardActions', 'Actions: {{title}}', { title: course.title })}>
          <button onClick={() => setDrawerId(course.id)} role="menuitem" type="button">{t('common.courseCover.open', 'Quick view')}</button>
          <button onClick={() => void openInstructorsDialog(course)} role="menuitem" type="button">{t('admin.courses.instructors', 'Instructors')}</button>
          <button onClick={() => window.location.assign(`/admin/courses/${course.id}`)} role="menuitem" type="button">{t('common.edit', 'Edit')}</button>
          {objectDialogs.menuItems('course', course.id, course.title)}
          <button className="ds-menu__danger" onClick={() => setDeletingId(course.id)} role="menuitem" type="button">{t('common.delete', 'Delete')}</button>
        </MoreMenu>
      </div>
      <div className="course-card__body">
        <a className="course-card__title" href={`/admin/courses/${course.id}`}>{course.title}</a>
        <p className="course-card__text">{course.description ? plainText(course.description).slice(0, 110) : '\u00a0'}</p>
        <div className="course-card__meta">
          <span><LineIcon name="clipboard" size={16} /> {course._count.lessons}</span>
          <time dateTime={course.updatedAt}>{formatDate(course.updatedAt)}</time>
        </div>
      </div>
    </article>
  );

  const courseColumns: Column<AdminCourseSummary>[] = [
    {
      key: 'course',
      priority: 'primary',
      label: t('admin.courses.col.course', 'Course'),
      render: (course) => (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div style={{ flex: 'none', width: 40, borderRadius: 8, overflow: 'hidden' }}><CourseCover color={course.color} icon={course.coverIcon} height={40} /></div>
          <div style={{ minWidth: 0 }}>
          <a className="td-title" href={`/admin/courses/${course.id}`}>{course.title}</a>
          {course.description ? (
            <div className="td-meta">{plainText(course.description).slice(0, 80)}{plainText(course.description).length > 80 ? '…' : ''}</div>
          ) : null}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      priority: 'primary',
      label: t('admin.courses.col.status', 'Status'),
      render: (course) => (
        <Badge variant={statusToBadgeVariant(course.status)}>
          {course.status === 'published' ? t('admin.courses.status.published', 'Published')
            : course.status === 'archived' ? t('admin.courses.status.archived', 'Archived')
            : t('admin.courses.status.draft', 'Draft')}
        </Badge>
      ),
    },
    {
      key: 'lessons',
      priority: 'secondary',
      label: t('admin.courses.col.lessons', 'Lessons'),
      render: (course) => course._count.lessons,
    },
    {
      key: 'updated',
      priority: 'secondary',
      label: t('admin.courses.col.updated', 'Updated'),
      render: (course) => (
        <span style={{ whiteSpace: 'nowrap', color: 'var(--color-text-muted)', fontSize: '13px' }}>
          {formatRelativeDate(course.updatedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      priority: 'secondary',
      label: '',
      render: (course) => (
        <div className="td-actions">
          <Button variant="ghost" size="sm" type="button" onClick={() => setDrawerId(course.id)}>
            {t('common.courseCover.open', 'Quick view')}
          </Button>
          <Button variant="ghost" size="sm" type="button" onClick={() => void openInstructorsDialog(course)}>
            {t('admin.courses.instructors', 'Instructors')}
          </Button>
          <MoreMenu label={t('admin.courses.cardActions', 'Actions: {{title}}', { title: course.title })}>{objectDialogs.menuItems('course', course.id, course.title)}</MoreMenu>
          <Button variant="ghost" size="sm" type="button" onClick={() => window.location.assign(`/admin/courses/${course.id}`)}>
            ✏ {t('common.edit', 'Edit')}
          </Button>
          <Button variant="ghost" size="sm" type="button" style={{ color: 'var(--color-danger)' }} onClick={() => setDeletingId(course.id)}>
            ✕
          </Button>
        </div>
      ),
    },
  ];

  return (
    <AdminPageLayout
      brandLabel={t('admin.navLink', 'Admin')}
      sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}
      navItems={navItems}
    >
      <PageTabs items={[{ href: '/admin/courses', label: t('admin.courses.tabs.courses'), current: true }, { href: '/admin/results/courses', label: t('admin.courses.tabs.analytics') }]} />
      <AdminPageHeader
        eyebrow={t('admin.courses.eyebrow', 'Learning content')}
        title={t('admin.courses.title', 'Courses')}
        subtitle={t('admin.courses.subtitle', 'Create and manage courses for your organization.')}
        action={library.data
          ? <FolderCreateMenu canCreateFolder={canAddSubfolder(library.data.folders, library.id)} itemLabel={t('admin.courses.createMenu.course', 'Course')} onCreateFolder={() => libraryActions.current?.createFolder()} onCreateItem={openCreate} t={t} />
          : <Button variant="primary" onClick={openCreate} type="button">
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
          <option value="oldest">{t('common.lib.oldest')}</option>
          <option value="name">{t('common.lib.byName')}</option>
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
          actionsRef={libraryActions} library={library} items={filteredCourses} columns={courseColumns}
          itemTitle={(course) => course.title} view={view} renderCard={renderCourseCard} showFolders={page === 1 && !search.trim() && statusFilter === 'all'}
          afterChange={() => void loadData()} label={t('admin.courses.title', 'Courses')}
          emptyMessage={t('admin.courses.empty', 'No courses yet. Create your first course.')} t={t}
          footer={<Pagination page={page} pageSize={pageState.data.pageSize} total={pageState.data.total} onPage={setPage} />}
        />
      ) : (
        <>
          <DataTable
            label={t('admin.courses.title', 'Courses')}
            columns={courseColumns}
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

      {/* Create course dialog */}
      <dialog className="admin-dialog" ref={dialogRef} onClose={() => setShowCreate(false)}>
        <div className="admin-dialog__header">
          <h2>{t('admin.courses.create', 'Create course')}</h2>
          <button
            className="admin-dialog__close"
            onClick={() => setShowCreate(false)}
            type="button"
            aria-label={t('common.close', 'Close')}
          >
            ✕
          </button>
        </div>

        <form className="admin-form" onSubmit={(e) => void handleCreate(e)}>
          <FormField
            id="course-title"
            label={t('admin.courses.form.title', 'Course title')}
            required
            error={createErrors.title}
            hint={!createErrors.title && formTitle.trim() ? `slug: ${slugifyTitle(formTitle)}` : undefined}
          >
            <input
              id="course-title"
              aria-describedby={createErrors.title ? 'course-title-error' : undefined}
              aria-invalid={Boolean(createErrors.title)}
              maxLength={160}
              type="text"
              value={formTitle}
              onChange={(e) => {
                setFormTitle(e.target.value);
                setCreateErrors((err) => clearFieldError(err, 'title'));
              }}
            />
          </FormField>

          <RichTextField id="course-description" label={t('admin.courses.form.description', 'Description')} value={formDescription} maxLength={1000} onChange={(next) => setFormDescription(next)} />

          <CourseCoverPicker color={newCover.color} icon={newCover.coverIcon} onChange={setNewCover} />

          {formState.status === 'error' ? (
            <p className="admin-form__error" role="alert">{formState.message}</p>
          ) : null}

          <div className="admin-form__actions">
            <button className="admin-btn admin-btn--secondary" onClick={() => setShowCreate(false)} type="button">
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              className="admin-btn admin-btn--primary"
              disabled={formState.status === 'submitting'}
              type="submit"
            >
              {formState.status === 'submitting' ? t('common.saving', 'Saving...') : t('admin.courses.create', 'Create course')}
            </button>
          </div>
        </form>
      </dialog>

      <dialog ref={instructorsDialogRef} className="admin-dialog" onClose={closeInstructorsDialog}>
        <div className="admin-dialog__header">
          <h2>
            {instructorsCourse
              ? t('admin.courses.instructorsDialogTitle', 'Instructors: {{title}}', { title: instructorsCourse.title })
              : ''}
          </h2>
          <button className="admin-dialog__close" type="button" aria-label={t('common.close', 'Close')} onClick={closeInstructorsDialog}>
            ✕
          </button>
        </div>
        <div className="admin-form">
          {instructorsState.status === 'error' ? (
            <p className="admin-form__error" role="alert">{instructorsState.message}</p>
          ) : null}

          <section className="admin-membership-section">
            <ul className="admin-membership-list">
              {courseInstructors.length === 0 ? (
                <li className="admin-membership-list__empty">{t('admin.courses.noInstructors', 'No instructors assigned.')}</li>
              ) : (
                courseInstructors.map((instructor) => (
                  <li key={instructor.id}>
                    <span>{formatUserName(instructor)}</span>
                    <button
                      className="admin-btn admin-btn--sm admin-btn--secondary"
                      type="button"
                      onClick={() => void handleRemoveInstructor(instructor.id)}
                    >
                      {t('admin.courses.removeInstructor', 'Remove')}
                    </button>
                  </li>
                ))
              )}
            </ul>
            <div className="admin-membership-add">
              <select value={addInstructorId} onChange={(e) => setAddInstructorId(e.target.value)}>
                <option value="">{t('admin.courses.selectInstructor', 'Select a user…')}</option>
                {usersAvailableToAdd(orgUsers, courseInstructors.map((i) => i.id)).map((u) => (
                  <option value={u.id} key={u.id}>{formatUserName(u)}</option>
                ))}
              </select>
              <button
                className="admin-btn admin-btn--sm admin-btn--primary"
                type="button"
                disabled={!addInstructorId}
                onClick={() => void handleAddInstructor()}
              >
                {t('admin.courses.addInstructor', 'Add')}
              </button>
            </div>
          </section>

          <div className="admin-form__actions">
            <button className="admin-btn admin-btn--secondary" type="button" onClick={closeInstructorsDialog}>
              {t('common.close', 'Close')}
            </button>
          </div>
        </div>
      </dialog>

      <ConfirmDialog
        open={deletingId !== null}
        title={t('admin.courses.deleteTitle', 'Delete course')}
        message={t('admin.courses.deleteConfirm', 'Delete "{{title}}"? This action cannot be undone.', {
          title: deletingCourse?.title ?? '',
        })}
        confirmLabel={t('common.delete', 'Delete')}
        cancelLabel={t('common.cancel', 'Cancel')}
        variant="danger"
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeletingId(null)}
      />
      <CourseDrawer courseId={drawerId} onClose={() => setDrawerId(null)} />
      {objectDialogs.node}
    </AdminPageLayout>
  );
}
