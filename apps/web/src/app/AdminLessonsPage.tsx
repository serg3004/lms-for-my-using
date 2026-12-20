import { Link, useNavigate } from 'react-router-dom';
import { RichTextField } from '../shared/RichTextField.js';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { apiRequest, ApiClientError } from '../shared/apiClient.js';
import { filterLessons, parseLessonOrder } from './admin-lessons/model.js';
import { lessonSlug } from '../shared/lessonSlug.js';
import { AdminPageHeader, AdminPageLayout, FormField, type AdminNavItem } from '../shared/adminPage.js';
import { clearFieldError, hasValidationErrors, validateRequiredFields, type FormValidationErrors } from '../shared/formValidation.js';
import { Badge, Button, DataTable, EmptyState, PageState, SearchInput, type Column } from '../shared/ui.js';
import { IconTile, LineIcon, type LineIconName } from '../shared/lineIcons.js';
import { PageTabs } from '../shared/libraryChrome.js';
import type { PaginatedResponse } from '../shared/api/types.js';
import { OrganizationLongreadSettings, useOrganizationLongreads } from '../features/longread-settings/OrganizationLongreadSettings.js';
import { useSession } from '../shared/session.js';
import { useAsyncData } from '../shared/useAsyncData.js';

type Course = { id: string; organizationId: string; title: string; slug: string; status: string };
type Lesson = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  type: string;
  order: number;
  status: string;
  courseId: string;
  course: { title: string };
};

type AdminLessonsData = { courses: Course[]; lessons: Lesson[] };

type LessonStatus = 'draft' | 'published' | 'archived';
type LessonType = 'video' | 'text' | 'test' | 'checklist' | 'workplace_check' | 'photo' | 'practical' | 'longread';

const LESSON_STATUSES: LessonStatus[] = ['draft', 'published', 'archived'];
const LESSON_TYPES: LessonType[] = ['video', 'text', 'test', 'checklist', 'workplace_check', 'photo', 'practical', 'longread'];

const LESSON_TYPE_ICON: Record<LessonType, { icon: LineIconName; tone: 'violet' | 'blue' | 'green' | 'amber' | 'red' | 'teal' | 'pink' }> = {
  video: { icon: 'video', tone: 'red' },
  text: { icon: 'file', tone: 'violet' },
  test: { icon: 'checkCircle', tone: 'blue' },
  checklist: { icon: 'clipboard', tone: 'teal' },
  workplace_check: { icon: 'shield', tone: 'amber' },
  photo: { icon: 'camera', tone: 'pink' },
  practical: { icon: 'edit', tone: 'green' },
  longread: { icon: 'layers', tone: 'teal' },
};

const LESSON_TYPE_LABEL_KEYS: Record<LessonType, string> = {
  video: 'typeVideo',
  text: 'typeText',
  test: 'typeTest',
  checklist: 'typeChecklist',
  workplace_check: 'typeWorkplaceCheck',
  photo: 'typePhoto',
  practical: 'typePractical',
  longread: 'typeLongread',
};

function lessonTypeLabel(t: TFunction, type: string) {
  const labelKey = LESSON_TYPE_LABEL_KEYS[type as LessonType] ?? 'typeText';
  return t(`admin.lessons.${labelKey}`, type);
}

/** The longread type exists only where an admin switched the feature on; an existing longread keeps its own (fixed) type. */
function selectableTypes(longreadEnabled: boolean, current?: string): LessonType[] {
  if (current === 'longread') return ['longread'];
  return longreadEnabled && !current ? LESSON_TYPES : LESSON_TYPES.filter((type) => type !== 'longread');
}

export function AdminLessonsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { currentUser } = useSession();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | LessonType>('all');
  const [courseFilter, setCourseFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | LessonStatus>('all');

  const createDialogRef = useRef<HTMLDialogElement>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createCourseId, setCreateCourseId] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState<LessonType>('text');
  const [description, setDescription] = useState('');
  const [order, setOrder] = useState('0');
  const [submitState, setSubmitState] = useState<{ status: 'idle' | 'saving' | 'error'; message?: string }>({
    status: 'idle',
  });
  const [createErrors, setCreateErrors] = useState<FormValidationErrors<'title'>>({});

  const editDialogRef = useRef<HTMLDialogElement>(null);
  const [editLesson, setEditLesson] = useState<Lesson | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editType, setEditType] = useState<LessonType>('text');
  const [editDescription, setEditDescription] = useState('');
  const [editOrder, setEditOrder] = useState('0');
  const [editStatus, setEditStatus] = useState<LessonStatus>('draft');
  const [editState, setEditState] = useState<{ status: 'idle' | 'saving' | 'error'; message?: string }>({
    status: 'idle',
  });
  const [editErrors, setEditErrors] = useState<FormValidationErrors<'title'>>({});

  const { state: loadState, reload: load } = useAsyncData<AdminLessonsData>(
    async () => {
      const [{ items: courses }, { items: lessons }] = await Promise.all([
        apiRequest<PaginatedResponse<Course>>('/courses?pageSize=200'),
        apiRequest<PaginatedResponse<Lesson>>('/lessons?pageSize=200'),
      ]);
      return { courses, lessons };
    },
    [t, currentUser],
    {
      unauthenticated: t('admin.lessons.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.lessons.loadError', 'Unable to load lesson editor.'),
    },
  );
  const longreads = useOrganizationLongreads(load);

  useEffect(() => {
    if (loadState.status === 'loaded') {
      setCreateCourseId((prev) => prev || loadState.data.courses[0]?.id || '');
    }
  }, [loadState]);

  useEffect(() => {
    if (showCreate) createDialogRef.current?.showModal();
    else createDialogRef.current?.close();
  }, [showCreate]);

  function openCreateDialog() {
    setTitle('');
    setType('text');
    setDescription('');
    setOrder('0');
    setCreateErrors({});
    setSubmitState({ status: 'idle' });
    setShowCreate(true);
  }

  async function handleCreateLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loadState.status !== 'loaded') return;
    const course = loadState.data.courses.find((c) => c.id === createCourseId);
    if (!course) return;

    const lessonTitle = title.trim();
    const slug = lessonSlug(lessonTitle);

    const errors = validateRequiredFields([{ name: 'title', value: lessonTitle, message: t('admin.lessons.titleRequired', 'Lesson title is required.') }]);
    if (hasValidationErrors(errors)) { setCreateErrors(errors); return; }
    setCreateErrors({});

    const orderValue = parseLessonOrder(order);
    if (orderValue === null) {
      setSubmitState({ status: 'error', message: t('admin.lessons.invalidInput', 'Enter a non-negative order number.') });
      return;
    }

    setSubmitState({ status: 'saving' });

    try {
      const created = await apiRequest<Lesson>(`/courses/${encodeURIComponent(course.id)}/lessons`, {
        method: 'POST',
        body: JSON.stringify({
          organizationId: course.organizationId,
          title: lessonTitle,
          slug,
          type,
          description: description.trim() || undefined,
          order: orderValue,
          status: 'draft',
        }),
      });
      setShowCreate(false);
      if (type === 'longread') navigate(`/admin/lessons/${created.id}/longread`);
      else await load();
    } catch (error) {
      const message =
        error instanceof ApiClientError && error.status === 409
          ? t('admin.lessons.lessonExists', 'A lesson with this slug already exists in the selected course.')
          : t('admin.lessons.saveError', 'Unable to create lesson.');
      setSubmitState({ status: 'error', message });
    }
  }

  function openEditDialog(lesson: Lesson) {
    setEditLesson(lesson);
    setEditTitle(lesson.title);
    setEditType(lesson.type as LessonType);
    setEditDescription(lesson.description ?? '');
    setEditOrder(String(lesson.order));
    setEditStatus(lesson.status as LessonStatus);
    setEditState({ status: 'idle' });
    setEditErrors({});
    editDialogRef.current?.showModal();
  }

  async function handleUpdateLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editLesson) return;

    const newTitle = editTitle.trim();

    const titleErrors = validateRequiredFields([{ name: 'title', value: newTitle, message: t('admin.lessons.titleRequired', 'Lesson title is required.') }]);
    if (hasValidationErrors(titleErrors)) { setEditErrors(titleErrors); return; }
    setEditErrors({});

    const newOrder = parseLessonOrder(editOrder);
    if (newOrder === null) {
      setEditState({ status: 'error', message: t('admin.lessons.invalidInput', 'Enter a non-negative order number.') });
      return;
    }

    setEditState({ status: 'saving' });

    try {
      await apiRequest<Lesson>(`/lessons/${encodeURIComponent(editLesson.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: newTitle,
          description: editDescription.trim() || null,
          type: editType,
          order: newOrder,
          status: editStatus,
        }),
      });
      editDialogRef.current?.close();
      setEditLesson(null);
      await load();
    } catch {
      setEditState({ status: 'error', message: t('admin.lessons.editError', 'Unable to update lesson.') });
    }
  }

  if (loadState.status === 'loading') {
    return (
      <main className="admin-state">
        <PageState message={t('admin.lessons.loading', 'Loading lesson editor...')} variant="loading" />
      </main>
    );
  }

  if (loadState.status === 'unauthenticated') {
    return (
      <main className="admin-state">
        <PageState
          title={t('admin.lessons.title', 'Lessons')}
          message={loadState.message}
          variant="error"
          action={<a href="/login">{t('login.navLink')}</a>}
        />
      </main>
    );
  }

  if (loadState.status === 'error' || loadState.status === 'notFound') {
    return (
      <main className="admin-state">
        <PageState title={t('admin.lessons.title', 'Lessons')} message={loadState.message} variant="error" />
      </main>
    );
  }

  const byOther = loadState.data.lessons.filter((lesson) => (courseFilter === 'all' || lesson.courseId === courseFilter) && (statusFilter === 'all' || lesson.status === statusFilter));
  const typeCounts = new Map<string, number>();
  for (const lesson of filterLessons(byOther, search, 'all')) typeCounts.set(lesson.type, (typeCounts.get(lesson.type) ?? 0) + 1);
  const totalCount = [...typeCounts.values()].reduce((sum, value) => sum + value, 0);
  const filteredLessons = filterLessons(byOther, search, typeFilter);
  const lessonColumns: Column<Lesson>[] = [
    {
      key: 'lesson',
      priority: 'primary',
      label: t('admin.lessons.col.lesson', 'Lesson'),
      render: (lesson) => {
        const look = LESSON_TYPE_ICON[lesson.type as LessonType] ?? LESSON_TYPE_ICON.text;
        return (
          <div className="lesson-cell">
            <IconTile name={look.icon} size={40} tone={look.tone} />
            <div>
              <button className="lesson-cell__title" onClick={() => openEditDialog(lesson)} type="button">{lesson.title}</button>
              <div className="td-meta">{lesson.slug}</div>
            </div>
          </div>
        );
      },
    },
    { key: 'course', priority: 'primary', label: t('admin.lessons.course', 'Course'), render: (lesson) => lesson.course.title },
    { key: 'type', priority: 'secondary', label: t('admin.lessons.fieldType', 'Type'), render: (lesson) => <Badge>{lessonTypeLabel(t, lesson.type)}</Badge> },
    {
      key: 'status',
      priority: 'secondary',
      label: t('admin.lessons.col.status', 'Status'),
      render: (lesson) => <Badge variant={lesson.status === 'published' ? 'published' : lesson.status === 'archived' ? 'neutral' : 'draft'}>{t(`admin.courses.status.${lesson.status}`, lesson.status)}</Badge>,
    },
    {
      key: 'actions',
      priority: 'secondary',
      label: '',
      render: (lesson) => <Button onClick={() => openEditDialog(lesson)} size="sm" type="button" variant="ghost"><LineIcon name="edit" size={16} /> {t('common.edit', 'Edit')}</Button>,
    },
  ];
  const longreadEnabled = longreads.enabled;

  const navItems: AdminNavItem[] = [
    { label: t('admin.courseBuilder.title', 'Course builder'), href: '/admin/courses' },
    { label: t('admin.lessons.title', 'Lessons'), href: '/admin/lessons', isCurrent: true },
  ];

  return (
    <AdminPageLayout
      brandLabel={t('admin.navLink', 'Admin')}
      sidebarLabel={t('admin.navLink', 'Admin')}
      navItems={navItems}
    >
      <PageTabs items={[{ href: '/admin/lessons', label: t('admin.lessons.tabs.tasks'), current: true }, { href: '/admin/analytics', label: t('admin.lessons.tabs.analytics') }]} />
      <AdminPageHeader
        eyebrow={t('admin.lessons.eyebrow', 'Learning content')}
        title={t('admin.lessons.title', 'Lessons')}
        subtitle={t('admin.lessons.subtitle', 'Manage lessons and publishing.')}
        action={
          <Button variant="primary" type="button" onClick={openCreateDialog} disabled={loadState.data.courses.length === 0}>
            + {t('admin.lessons.createTitle', 'Create lesson')}
          </Button>
        }
      />

      <div className="lib-toolbar">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('admin.lessons.searchPlaceholder', 'Find lesson')}
        />
        <select aria-label={t('admin.lessons.course', 'Course')} className="lib-select" onChange={(e) => setCourseFilter(e.target.value)} value={courseFilter}>
          <option value="all">{t('admin.lessons.allCourses', 'All courses')}</option>
          {loadState.data.courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
        </select>
        <select aria-label={t('admin.lessons.col.status', 'Status')} className="lib-select" onChange={(e) => setStatusFilter(e.target.value as 'all' | LessonStatus)} value={statusFilter}>
          <option value="all">{t('admin.courses.allStatuses', 'All statuses')}</option>
          {LESSON_STATUSES.map((status) => <option key={status} value={status}>{t(`admin.courses.status.${status}`, status)}</option>)}
        </select>
      </div>

      <div aria-label={t('admin.lessons.fieldType', 'Type')} className="lib-chips" role="group">
        <button aria-pressed={typeFilter === 'all'} className="lib-chip" onClick={() => setTypeFilter('all')} type="button">
          {t('admin.lessons.allTypes', 'All types')} <span>{totalCount}</span>
        </button>
        {selectableTypes(longreadEnabled).map((lessonType) => (
          <button aria-pressed={typeFilter === lessonType} className="lib-chip" key={lessonType} onClick={() => setTypeFilter(lessonType)} type="button">
            <LineIcon name={LESSON_TYPE_ICON[lessonType].icon} size={16} /> {lessonTypeLabel(t, lessonType)} <span>{typeCounts.get(lessonType) ?? 0}</span>
          </button>
        ))}
      </div>

      {filteredLessons.length === 0 ? (
        <EmptyState message={t('admin.lessons.noResults', 'No lessons found.')} />
      ) : (
        <DataTable
          columns={lessonColumns}
          keyExtractor={(lesson) => lesson.id}
          label={t('admin.lessons.title', 'Lessons')}
          responsiveDetails={{ label: t('courses.details'), expandLabel: (lesson) => `${t('courses.details')}: ${lesson.title}`, collapseLabel: (lesson) => `${t('courses.details')}: ${lesson.title}` }}
          rows={filteredLessons}
        />
      )}

      <details className="lib-settings" open>
        <summary>{t('admin.courses.longreadSettings', 'Longread settings')}</summary>
        <OrganizationLongreadSettings feature={longreads} />
      </details>

      <dialog ref={createDialogRef} className="admin-dialog" onClose={() => setShowCreate(false)}>
        <header className="admin-dialog__header">
          <h2>{t('admin.lessons.createTitle', 'Create lesson')}</h2>
          <button className="admin-dialog__close" type="button" aria-label={t('admin.lessons.close', 'Close')} onClick={() => setShowCreate(false)}>
            ×
          </button>
        </header>
        {loadState.data.courses.length === 0 ? (
          <EmptyState message={t('admin.lessons.noCourses', 'Create a course before adding lessons.')} />
        ) : (
          <form className="admin-form" onSubmit={handleCreateLesson}>
            <FormField id="lesson-create-course" label={t('admin.lessons.course', 'Course')}>
              <select id="lesson-create-course" value={createCourseId} onChange={(event) => setCreateCourseId(event.target.value)}>
                {loadState.data.courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="lesson-create-title" label={t('admin.lessons.lessonTitle', 'Lesson title')} required error={createErrors.title}>
              <input id="lesson-create-title" aria-describedby={createErrors.title ? 'lesson-create-title-error' : undefined} aria-invalid={Boolean(createErrors.title)} value={title} onChange={(event) => { setTitle(event.target.value); setCreateErrors((prev) => clearFieldError(prev, 'title')); }} maxLength={160} />
            </FormField>
            <FormField id="lesson-create-type" label={t('admin.lessons.fieldType', 'Type')}>
              <select id="lesson-create-type" value={type} onChange={(event) => setType(event.target.value as LessonType)}>
                {selectableTypes(longreadEnabled).map((lessonType) => (
                  <option key={lessonType} value={lessonType}>
                    {lessonTypeLabel(t, lessonType)}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="lesson-create-order" label={t('admin.lessons.order', 'Order')}>
              <input id="lesson-create-order" value={order} onChange={(event) => setOrder(event.target.value)} inputMode="numeric" />
            </FormField>
            <RichTextField id="lesson-create-description" label={t('admin.lessons.description', 'Description')} value={description} maxLength={1000} onChange={(next) => setDescription(next)} />
            {submitState.status === 'error' ? (
              <p className="admin-form__error" role="alert">{submitState.message}</p>
            ) : null}
            <div className="admin-form__actions">
              <button className="admin-btn admin-btn--secondary" type="button" onClick={() => setShowCreate(false)}>
                {t('admin.lessons.cancel', 'Cancel')}
              </button>
              <button className="admin-btn admin-btn--primary" type="submit" disabled={submitState.status === 'saving'}>
                {submitState.status === 'saving' ? t('admin.lessons.saving', 'Creating...') : t('admin.lessons.create', 'Create draft')}
              </button>
            </div>
          </form>
        )}
      </dialog>

      <dialog ref={editDialogRef} className="admin-dialog" onClose={() => setEditLesson(null)}>
        <header className="admin-dialog__header">
          <h2>{t('admin.lessons.editTitle', 'Edit lesson')}</h2>
          <button
            className="admin-dialog__close"
            type="button"
            aria-label={t('admin.lessons.close', 'Close')}
            onClick={() => editDialogRef.current?.close()}
          >
            ×
          </button>
        </header>
        {editLesson?.type === 'longread' && <Link className="admin-btn admin-btn--primary" to={`/admin/lessons/${editLesson.id}/longread`}>{t('longread.openEditor')}</Link>}
        <form className="admin-form" onSubmit={handleUpdateLesson}>
          <FormField id="lesson-edit-title" label={t('admin.lessons.lessonTitle', 'Lesson title')} required error={editErrors.title}>
            <input id="lesson-edit-title" aria-describedby={editErrors.title ? 'lesson-edit-title-error' : undefined} aria-invalid={Boolean(editErrors.title)} value={editTitle} onChange={(event) => { setEditTitle(event.target.value); setEditErrors((prev) => clearFieldError(prev, 'title')); }} maxLength={160} />
          </FormField>
          <FormField id="lesson-edit-type" label={t('admin.lessons.fieldType', 'Type')}>
            <select id="lesson-edit-type" value={editType} onChange={(event) => setEditType(event.target.value as LessonType)}>
              {selectableTypes(longreadEnabled, editLesson?.type).map((lessonType) => (
                <option key={lessonType} value={lessonType}>
                  {lessonTypeLabel(t, lessonType)}
                </option>
              ))}
            </select>
          </FormField>
          <FormField id="lesson-edit-order" label={t('admin.lessons.order', 'Order')}>
            <input id="lesson-edit-order" value={editOrder} onChange={(event) => setEditOrder(event.target.value)} inputMode="numeric" />
          </FormField>
          <FormField id="lesson-edit-status" label={t('admin.lessons.col.status', 'Status')}>
            <select id="lesson-edit-status" value={editStatus} onChange={(event) => setEditStatus(event.target.value as LessonStatus)}>
              {LESSON_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </FormField>
          <RichTextField id="lesson-edit-description" label={t('admin.lessons.description', 'Description')} value={editDescription} maxLength={1000} onChange={(next) => setEditDescription(next)} />
          {editState.status === 'error' ? (
            <p className="admin-form__error" role="alert">{editState.message}</p>
          ) : null}
          <div className="admin-form__actions">
            <button className="admin-btn admin-btn--secondary" type="button" onClick={() => editDialogRef.current?.close()}>
              {t('admin.lessons.cancel', 'Cancel')}
            </button>
            <button className="admin-btn admin-btn--primary" type="submit" disabled={editState.status === 'saving'}>
              {editState.status === 'saving' ? t('admin.lessons.updating', 'Saving...') : t('admin.lessons.update', 'Save changes')}
            </button>
          </div>
        </form>
      </dialog>
    </AdminPageLayout>
  );
}
