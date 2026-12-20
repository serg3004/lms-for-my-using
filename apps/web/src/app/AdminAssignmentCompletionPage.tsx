import { type FormEvent, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../shared/formatDate.js';

import { ApiClientError, apiRequest } from '../shared/apiClient.js';
import { AdminCard, AdminPageHeader, AdminPageLayout, FormField, type AdminNavItem } from '../shared/adminPage.js';
import { listDepartments } from '../shared/api/departments.js';
import { clearFieldError, type FormValidationErrors } from '../shared/formValidation.js';
import { FolderCreateMenu } from '../shared/folders/FolderCreateMenu.js';
import { FolderLibraryTable, type FolderLibraryActions } from '../shared/folders/FolderLibraryTable.js';
import { canAddSubfolder } from '../shared/folders/folderTree.js';
import { useLibraryFolders } from '../shared/folders/useLibraryFolders.js';
import { Avatar, Button, ConfirmDialog, DataTable, Dialog, EmptyState, MoreMenu, PageState, type Column } from '../shared/ui.js';
import { IconTile } from '../shared/lineIcons.js';
import { deleteAssignment, sendAssignmentReminders, updateAssignmentDue } from '../shared/api/assignmentActions.js';
import { downloadCsvFile } from '../shared/downloadCsv.js';
import { toCsv } from '../features/admin-users-import/importFile.js';
import type { PaginatedResponse } from '../shared/api/types.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { AssignmentsByCourse } from './admin-assignments/AssignmentsByCourse.js';
import { AssignmentsCalendar } from './admin-assignments/AssignmentsCalendar.js';
import { AssignmentsFilterBar, type AssignmentsViewKind } from './admin-assignments/AssignmentsFilters.js';
import {
  EMPTY_ASSIGNMENT_FILTERS,
  countByLook,
  dayKey,
  daysToDue,
  describeAssignments,
  filterAssignmentRows,
  isOpenAssignment,
  type AssignmentFilters,
  type AssignmentRow,
  findCourseTitle,
  findDepartmentLabel,
  findGroupLabel,
  findUserLabel,
  getUserLabel,
  type Assignment,
  type AssignmentStatus,
  type Course,
  type Department,
  type Group,
  type Progress,
  type User,
} from './admin-assignments/model.js';

type AdminAssignmentCompletionData = {
  courses: Course[];
  users: User[];
  groups: Group[];
  departments: Department[];
  assignments: Assignment[];
  progressItems: Progress[];
};

const COURSE_TONES = ['amber', 'teal', 'red', 'violet', 'blue', 'green'] as const;

export function AdminAssignmentCompletionPage() {
  const { t } = useTranslation();
  const [courseId, setCourseId] = useState('');
  const [assignTo, setAssignTo] = useState<'user' | 'group' | 'department'>('user');
  const [userId, setUserId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [includeDescendants, setIncludeDescendants] = useState(false);
  const [dueAt, setDueAt] = useState('');
  const [completionStatus, setCompletionStatus] = useState<'in_progress' | 'completed'>('in_progress');
  const [score, setScore] = useState('');
  const [submitState, setSubmitState] = useState<{ status: 'idle' | 'saving' | 'error'; message?: string }>({
    status: 'idle',
  });
  const [recordErrors, setRecordErrors] = useState<FormValidationErrors<'score'>>({});
  const assignDialogRef = useRef<HTMLDialogElement>(null);
  const progressDialogRef = useRef<HTMLDialogElement>(null);
  const library = useLibraryFolders('assignment');
  const libraryActions = useRef<FolderLibraryActions>(null);

  const navItems: AdminNavItem[] = [
    { label: t('admin.assignments.title', 'Assignments'), href: '/admin/assignments', isCurrent: true },
  ];

  const [filters, setFilters] = useState<AssignmentFilters>(EMPTY_ASSIGNMENT_FILTERS);
  const [view, setView] = useState<AssignmentsViewKind>('list');
  const [monthOffset, setMonthOffset] = useState(0);
  const [dueTarget, setDueTarget] = useState<{ ids: string[]; value: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ ids: string[]; clear?: () => void } | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const pendingCourseIdRef = useRef<string | undefined>(undefined);

  const { state: loadState, reload: loadData } = useAsyncData<AdminAssignmentCompletionData>(
    async () => {
      const [{ items: courses }, { items: users }, groups, { items: departments }, { items: assignments }, { items: progressItems }] = await Promise.all([
        apiRequest<PaginatedResponse<Course>>('/courses?pageSize=200'),
        apiRequest<PaginatedResponse<User>>('/users?pageSize=200'),
        apiRequest<Group[]>('/groups'),
        listDepartments({ status: 'active', pageSize: 200 }),
        apiRequest<PaginatedResponse<Assignment>>('/assignments?pageSize=200'),
        apiRequest<PaginatedResponse<Progress>>('/progress?pageSize=200'),
      ]);
      const selectedCourseId = pendingCourseIdRef.current ?? (courseId || courses[0]?.id || '');
      pendingCourseIdRef.current = undefined;

      setCourseId(selectedCourseId);
      setUserId((current) => current || users[0]?.id || '');
      setGroupId((current) => current || groups[0]?.id || '');
      setDepartmentId((current) => current || departments[0]?.id || '');
      return { courses, users, groups, departments, assignments, progressItems };
    },
    [t],
    {
      unauthenticated: t('admin.assignments.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.assignments.loadError', 'Unable to load assignment management data.'),
    },
  );

  const selectedCourse = useMemo(() => {
    return loadState.status === 'loaded' ? loadState.data.courses.find((c) => c.id === courseId) : undefined;
  }, [courseId, loadState]);

  function openAssignDialog() {
    setSubmitState({ status: 'idle' });
    assignDialogRef.current?.showModal();
  }

  function openProgressDialog() {
    setSubmitState({ status: 'idle' });
    setRecordErrors({});
    progressDialogRef.current?.showModal();
  }

  async function handleCreateAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loadState.status !== 'loaded' || !selectedCourse) return;
    if (assignTo === 'user' && !userId) return;
    if (assignTo === 'group' && !groupId) return;
    if (assignTo === 'department' && !departmentId) return;

    setSubmitState({ status: 'saving' });

    try {
      await apiRequest<Assignment>('/assignments', {
        method: 'POST',
        body: JSON.stringify({
          organizationId: selectedCourse.organizationId,
          courseId: selectedCourse.id,
          ...(assignTo === 'user'
            ? { userId }
            : assignTo === 'group'
              ? { groupId }
              : { departmentId, includeDescendants }),
          status: 'assigned',
          dueAt: dueAt || undefined,
          ...(library.status === 'loaded' && library.id ? { folderId: library.id } : {}),
        }),
      });
      setDueAt('');
      setSubmitState({ status: 'idle' });
      assignDialogRef.current?.close();
      await loadData();
    } catch (error) {
      const message =
        error instanceof ApiClientError && error.status === 409
          ? t('admin.assignments.alreadyAssigned', 'This course is already assigned to the selected learner.')
          : t('admin.assignments.saveError', 'Unable to create assignment.');
      setSubmitState({ status: 'error', message });
    }
  }

  async function handleRecordCompletion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loadState.status !== 'loaded' || !selectedCourse || !userId) {
      return;
    }

    const scoreValue = score.trim() ? Number(score) : undefined;

    if (scoreValue !== undefined && (!Number.isInteger(scoreValue) || scoreValue < 0 || scoreValue > 100)) {
      setRecordErrors({ score: t('admin.assignments.invalidScore', 'Score must be an integer from 0 to 100.') });
      return;
    }
    setRecordErrors({});

    setSubmitState({ status: 'saving' });

    try {
      await apiRequest<Progress>('/progress', {
        method: 'POST',
        body: JSON.stringify({
          organizationId: selectedCourse.organizationId,
          courseId: selectedCourse.id,
          userId,
          status: completionStatus,
          score: scoreValue,
          completedAt: completionStatus === 'completed' ? new Date().toISOString() : undefined,
        }),
      });
      setScore('');
      setSubmitState({ status: 'idle' });
      progressDialogRef.current?.close();
      await loadData();
    } catch {
      setSubmitState({
        status: 'error',
        message: t('admin.assignments.progressError', 'Unable to record course completion progress.'),
      });
    }
  }

  async function runAction(action: () => Promise<string>, failure: string) {
    setBusy(true);
    try {
      setNotice({ tone: 'ok', text: await action() });
    } catch {
      setNotice({ tone: 'warn', text: failure });
    } finally {
      setBusy(false);
    }
    await loadData();
  }

  function remind(ids: string[], clear?: () => void) {
    void runAction(async () => {
      const { sent } = await sendAssignmentReminders(ids);
      clear?.();
      return sent > 0 ? t('admin.assignmentsView.reminded', 'Reminders sent: {{n}}', { n: sent }) : t('admin.assignmentsView.nothingToRemind', 'Nothing to remind: the chosen assignments are already closed');
    }, t('admin.assignmentsView.actionError', 'The action failed. Try again.'));
  }

  function setStatusFor(ids: string[], status: AssignmentStatus, clear?: () => void) {
    void runAction(async () => {
      await Promise.all(ids.map((id) => apiRequest<Assignment>(`/assignments/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify({ status }) })));
      clear?.();
      return t('admin.assignmentsView.done', 'Done: {{n}}', { n: ids.length });
    }, t('admin.assignmentsView.actionError', 'The action failed. Try again.'));
  }

  function moveDue(ids: string[], dueAt: string | null, clear?: () => void) {
    void runAction(async () => {
      const results = await Promise.allSettled(ids.map((id) => updateAssignmentDue(id, dueAt)));
      clear?.();
      setDueTarget(null);
      const moved = results.filter((result) => result.status === 'fulfilled').length;
      return t('admin.assignmentsView.dueMoved', 'Due date changed: {{n}}', { n: moved });
    }, t('admin.assignmentsView.actionError', 'The action failed. Try again.'));
  }

  function shiftDue(rows: AssignmentRow[], days: number, clear: () => void) {
    void runAction(async () => {
      const open = rows.filter((row) => isOpenAssignment(row));
      const results = await Promise.allSettled(open.map((row) => {
        const base = row.dueAt ? new Date(row.dueAt) : new Date();
        base.setDate(base.getDate() + days);
        return updateAssignmentDue(row.id, base.toISOString());
      }));
      clear();
      return t('admin.assignmentsView.dueMoved', 'Due date changed: {{n}}', { n: results.filter((result) => result.status === 'fulfilled').length });
    }, t('admin.assignmentsView.actionError', 'The action failed. Try again.'));
  }

  function removeAssignments() {
    const target = confirmDelete;
    if (!target) return;
    setConfirmDelete(null);
    void runAction(async () => {
      await Promise.all(target.ids.map(deleteAssignment));
      target.clear?.();
      return t('admin.assignmentsView.deleted', 'Deleted: {{n}}', { n: target.ids.length });
    }, t('admin.assignmentsView.actionError', 'The action failed. Try again.'));
  }

  function exportList(rows: AssignmentRow[], data: AdminAssignmentCompletionData) {
    const header = [t('admin.assignments.col.learner', 'Learner'), t('admin.assignments.col.course', 'Course'), t('admin.assignments.col.dueAt', 'Due date'), t('admin.assignmentsView.col.source', 'Source'), t('admin.assignmentsView.col.progress', 'Progress'), t('admin.assignments.col.status', 'Status')];
    const body = rows.map((row) => [
      learnerText(row, data),
      findCourseTitle(data.courses, row.courseId),
      row.dueAt ? dayKey(row.dueAt) : '',
      t(`admin.assignmentsView.source.${row.source ?? 'manual'}`, row.source ?? 'manual'),
      row.percent === null ? '' : `${row.percent}%`,
      t(`admin.assignmentsView.look.${row.look}`, row.look),
    ]);
    downloadCsvFile(`assignments-${dayKey(new Date())}.csv`, toCsv([header, ...body]));
  }

  function learnerText(a: Pick<Assignment, 'userId' | 'groupId' | 'departmentId' | 'includeDescendants'>, data: AdminAssignmentCompletionData): string {
    if (a.userId) return findUserLabel(data.users, a.userId, a.userId);
    if (a.groupId) return findGroupLabel(data.groups, a.groupId, t('admin.assignments.groupAssignment', 'Group'));
    return `${findDepartmentLabel(data.departments, a.departmentId ?? null, t('admin.assignments.departmentAssignment', 'Department'))}${a.includeDescendants ? ` (${t('admin.assignments.includeDescendantsShort', '+ sub-departments')})` : ''}`;
  }

  if (loadState.status === 'loading') {
    return (
      <main className="admin-state">
        <PageState message={t('admin.assignments.loading', 'Loading assignment management...')} variant="loading" />
      </main>
    );
  }

  if (loadState.status === 'unauthenticated' || loadState.status === 'notFound' || loadState.status === 'error') {
    return (
      <main className="admin-state">
        <PageState title={t('admin.assignments.title', 'Assignments')} message={loadState.message} variant="error" />
      </main>
    );
  }

  const data = loadState.data;
  const now = Date.now();
  const allRows = describeAssignments(data.assignments, data.courses, data.progressItems, now);
  const openFolderId = library.status === 'loaded' ? library.id : null;
  // The calendar and the by-course cards look at every assignment; only the list is cut by the open folder.
  const visible = filterAssignmentRows(allRows, filters, (row) => `${learnerText(row, data)} ${findCourseTitle(data.courses, row.courseId)}`);
  const folderRows = library.data ? visible.filter((row) => (row.folderId ?? null) === openFolderId || filters.query !== '') : visible;
  const counts = countByLook(allRows);
  const overdueIds = allRows.filter((row) => row.look === 'overdue').map((row) => row.id);

  const lookLabel = (row: AssignmentRow) => t(`admin.assignmentsView.look.${row.look}`, row.look);
  const assignmentColumns: Column<AssignmentRow>[] = [
    { key: 'learner', label: t('admin.assignments.col.learner', 'Learner'), priority: 'primary', render: (a) => {
      const name = learnerText(a, data);
      const [first = '', last = ''] = name.split(/\s+/);
      return <div className="user-cell">{a.userId ? <Avatar firstName={last ? first : name} lastName={last || undefined} size="md" /> : <IconTile name="users" size={40} tone="blue" />}<div className="user-cell__text"><b>{name}</b></div></div>;
    } },
    { key: 'course', label: t('admin.assignments.col.course', 'Course'), priority: 'primary', render: (a) => (
      <div className="user-cell"><IconTile name="book" size={36} tone={COURSE_TONES[a.courseId.charCodeAt(a.courseId.length - 1) % COURSE_TONES.length]!} /><div className="user-cell__text"><b>{findCourseTitle(data.courses, a.courseId)}</b></div></div>
    ) },
    { key: 'dueAt', label: t('admin.assignments.col.dueAt', 'Due date'), priority: 'secondary', render: (a) => {
      if (!a.dueAt) return t('admin.assignments.noDueDate', '—');
      const days = daysToDue(a.dueAt, now);
      const hint = !isOpenAssignment(a) ? '' : days < 0 ? t('admin.assignmentsView.overdueBy', 'overdue by {{days}} d', { days: -days }) : days === 0 ? t('admin.assignmentsView.dueToday', 'today') : t('admin.assignmentsView.dueIn', 'in {{days}} d', { days });
      return <>{formatDate(a.dueAt)}{hint ? <small className={`as-due${a.look === 'overdue' ? ' as-due--bad' : ''}`}>{hint}</small> : null}</>;
    } },
    { key: 'source', label: t('admin.assignmentsView.col.source', 'Source'), priority: 'secondary', render: (a) => <span className={`as-source as-source--${a.source ?? 'manual'}`}>{t(`admin.assignmentsView.source.${a.source ?? 'manual'}`, a.source ?? 'manual')}</span> },
    { key: 'progress', label: t('admin.assignmentsView.col.progress', 'Progress'), priority: 'secondary', render: (a) => a.percent === null ? t('admin.assignments.noScore', '—') : (
      <span className="as-progress"><i aria-hidden="true"><b className={`as-look--${a.look}`} style={{ width: `${a.percent}%` }} /></i>{a.percent}%</span>
    ) },
    { key: 'status', label: t('admin.assignments.col.status', 'Status'), priority: 'secondary', render: (a) => <span className={`as-badge as-badge--${a.look}`}>{lookLabel(a)}</span> },
    { key: 'actions', label: '', priority: 'primary', render: (a) => (
      <MoreMenu label={t('admin.assignmentsView.rowActions', 'Actions: {{name}}', { name: learnerText(a, data) })}>
        {isOpenAssignment(a) && <button onClick={() => setDueTarget({ ids: [a.id], value: a.dueAt ? dayKey(a.dueAt) : '' })} role="menuitem" type="button">{t('admin.assignmentsView.moveDue', 'Change due date')}</button>}
        {isOpenAssignment(a) && <button onClick={() => remind([a.id])} role="menuitem" type="button">{t('admin.assignmentsView.remind', 'Remind')}</button>}
        {isOpenAssignment(a) && <button onClick={() => setStatusFor([a.id], 'completed')} role="menuitem" type="button">{t('admin.assignmentsView.markDone', 'Mark as completed')}</button>}
        {isOpenAssignment(a) && <button onClick={() => setStatusFor([a.id], 'cancelled')} role="menuitem" type="button">{t('admin.assignmentsView.cancelAssignment', 'Cancel assignment')}</button>}
        {a.status === 'cancelled' && <button onClick={() => setStatusFor([a.id], 'assigned')} role="menuitem" type="button">{t('admin.assignmentsView.resume', 'Resume')}</button>}
        <button onClick={() => setConfirmDelete({ ids: [a.id] })} role="menuitem" type="button">{t('admin.assignmentsView.delete', 'Delete')}</button>
      </MoreMenu>
    ) },
  ];

  const bulkActions = (picked: AssignmentRow[], clear: () => void) => {
    const ids = picked.map((row) => row.id);
    return <>
      <Button disabled={busy} onClick={() => remind(ids, clear)} type="button" variant="secondary">{t('admin.assignmentsView.remind', 'Remind')}</Button>
      <Button disabled={busy} onClick={() => shiftDue(picked, 7, clear)} type="button" variant="secondary">{t('admin.assignmentsView.bulkDue', 'Move due date by 7 days')}</Button>
      <Button disabled={busy} onClick={() => setStatusFor(ids, 'cancelled', clear)} type="button" variant="secondary">{t('admin.assignmentsView.cancelBulk', 'Cancel')}</Button>
      <Button disabled={busy} onClick={() => setConfirmDelete({ ids, clear })} type="button" variant="danger">{t('admin.assignmentsView.delete', 'Delete')}</Button>
    </>;
  };

  const listEmpty = filters.query || filters.look || filters.courseId || filters.source || filters.from || filters.to || filters.day
    ? t('admin.assignmentsView.emptyFiltered', 'No assignments found. Change the filters or reset them.')
    : t('admin.assignments.empty', 'No assignments found.');
  const details = { label: t('courses.details'), expandLabel: (a: AssignmentRow) => `${t('courses.details')}: ${findCourseTitle(data.courses, a.courseId)}`, collapseLabel: (a: AssignmentRow) => `${t('courses.details')}: ${findCourseTitle(data.courses, a.courseId)}` };
  const dayTitle = filters.day ? t('admin.assignmentsView.dueOn', 'Due on {{date}}', { date: formatDate(`${filters.day}T12:00:00`) }) : '';

  return (
    <AdminPageLayout
      brandLabel={t('admin.navLink', 'Admin')}
      sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}
      navItems={navItems}
    >
      <AdminPageHeader
        eyebrow={t('admin.assignments.eyebrow', 'Required learning')}
        title={t('admin.assignments.title', 'Assignments')}
        subtitle={t('admin.assignments.subtitle', 'Assign courses to learners and track completion.')}
        action={
          <div className="admin-header-actions">
            <Button variant="secondary" type="button" onClick={() => exportList(visible, data)} disabled={visible.length === 0}>
              {t('admin.assignmentsView.export', 'Export')}
            </Button>
            {overdueIds.length > 0 && (
              <Button variant="secondary" type="button" onClick={() => remind(overdueIds)} disabled={busy}>
                {t('admin.assignmentsView.remindOverdue', 'Remind overdue')}
              </Button>
            )}
            {library.data ? (
              <FolderCreateMenu
                canCreateFolder={canAddSubfolder(library.data.folders, library.id)}
                itemLabel={t('admin.assignments.createMenu.assignment', 'Assignment')}
                onCreateFolder={() => libraryActions.current?.createFolder()}
                onCreateItem={openAssignDialog}
                t={t}
              />
            ) : (
              <Button
                variant="primary"
                type="button"
                onClick={openAssignDialog}
                disabled={data.courses.length === 0 || data.users.length === 0}
              >
                + {t('admin.assignments.create', 'Assign course')}
              </Button>
            )}
            <Button variant="secondary" type="button" onClick={openProgressDialog} disabled={!selectedCourse || !userId}>
              {t('admin.assignments.recordProgress', 'Record progress')}
            </Button>
          </div>
        }
      />

      {notice && <p className={`as-notice as-notice--${notice.tone}`} role="status">{notice.text}</p>}

      <section aria-label={t('admin.assignments.listTitle', 'Assignments')} className="as-block">
        <h2 className="ui-visually-hidden">{t('admin.assignments.listTitle', 'Assignments')}</h2>
        <AssignmentsFilterBar
          counts={counts}
          courses={data.courses}
          filters={filters}
          onChange={setFilters}
          onView={setView}
          total={allRows.length}
          view={view}
        />
        {view === 'list' && (library.data ? (
          <FolderLibraryTable<AssignmentRow>
            actionsRef={libraryActions} library={library} items={folderRows}
            columns={assignmentColumns}
            itemTitle={(a) => findCourseTitle(data.courses, a.courseId)} showFolders={!filters.query}
            afterChange={() => void loadData()} emptyMessage={listEmpty}
            itemBatchActions={bulkActions}
            label={t('admin.assignments.listTitle', 'Assignments')} t={t}
          />
        ) : (
          <DataTable<AssignmentRow>
            label={t('admin.assignments.listTitle', 'Assignments')}
            columns={assignmentColumns}
            rows={visible}
            keyExtractor={(a) => a.id}
            responsiveDetails={details}
            emptyMessage={listEmpty}
          />
        ))}
        {view === 'calendar' && (
          <>
            <AssignmentsCalendar
              monthOffset={monthOffset}
              onMonth={setMonthOffset}
              onPick={(day) => setFilters({ ...filters, day })}
              pickedDay={filters.day}
              rows={filterAssignmentRows(allRows, { ...filters, day: '' }, (row) => `${learnerText(row, data)} ${findCourseTitle(data.courses, row.courseId)}`)}
            />
            {filters.day && (
              <>
                <h3>{dayTitle}</h3>
                <DataTable<AssignmentRow>
                  label={dayTitle}
                  columns={assignmentColumns}
                  rows={visible}
                  keyExtractor={(a) => a.id}
                  responsiveDetails={details}
                  emptyMessage={t('admin.assignmentsView.nothingOnDay', 'Nothing is assigned for this day.')}
                />
              </>
            )}
          </>
        )}
        {view === 'course' && (
          <AssignmentsByCourse
            courses={data.courses}
            onAssignMore={(courseId) => { setCourseId(courseId); openAssignDialog(); }}
            onShowList={(courseId) => { setFilters({ ...filters, courseId }); setView('list'); }}
            rows={visible}
          />
        )}
      </section>

      <AdminCard>
        <h2>{t('admin.assignments.progressListTitle', 'Course progress')}</h2>
        <DataTable<Progress>
          label={t('admin.assignments.progressListTitle', 'Course progress')}
          columns={[
            { key: 'course', label: t('admin.assignments.col.course', 'Course'), priority: 'primary', render: (p) => findCourseTitle(loadState.data.courses, p.courseId) },
            { key: 'learner', label: t('admin.assignments.col.learner', 'Learner'), priority: 'primary', render: (p) => findUserLabel(loadState.data.users, p.userId, t('admin.assignments.groupAssignment', 'Group')) },
            { key: 'status', label: t('admin.assignments.col.status', 'Status'), priority: 'secondary', render: (p) => (
              p.status === 'completed'
                ? t('admin.assignments.completed', 'Completed')
                : t('admin.assignments.inProgress', 'In progress')
            )},
            { key: 'score', label: t('admin.assignments.col.score', 'Score'), priority: 'secondary', render: (p) => p.score !== null ? `${p.score}%` : t('admin.assignments.noScore', '—') },
          ] satisfies Column<Progress>[]}
          rows={loadState.data.progressItems}
          keyExtractor={(p) => p.id}
          responsiveDetails={{ label: t('courses.details'), expandLabel: (p) => `${t('courses.details')}: ${findCourseTitle(loadState.data.courses, p.courseId)}`, collapseLabel: (p) => `${t('courses.details')}: ${findCourseTitle(loadState.data.courses, p.courseId)}` }}
          emptyMessage={t('admin.assignments.progressEmpty', 'No course progress found.')}
        />
      </AdminCard>

      <Dialog className="as-due-dialog" labelledBy="as-due-title" onClose={() => setDueTarget(null)} open={dueTarget !== null}>
        <h2 id="as-due-title">{t('admin.assignmentsView.moveDue', 'Change due date')}</h2>
        <FormField id="as-due-input" label={t('admin.assignmentsView.newDue', 'New due date')}>
          <input id="as-due-input" onChange={(event) => setDueTarget((current) => (current ? { ...current, value: event.target.value } : current))} type="date" value={dueTarget?.value ?? ''} />
        </FormField>
        <div className="ds-dialog__actions">
          <Button onClick={() => setDueTarget(null)} type="button" variant="secondary">{t('admin.assignments.cancel', 'Cancel')}</Button>
          <Button disabled={busy} onClick={() => dueTarget && moveDue(dueTarget.ids, dueTarget.value ? new Date(`${dueTarget.value}T00:00:00`).toISOString() : null)} type="button" variant="primary">{dueTarget?.value ? t('admin.assignmentsView.saveDue', 'Save') : t('admin.assignmentsView.clearDue', 'Remove due date')}</Button>
        </div>
      </Dialog>

      <ConfirmDialog
        busy={busy}
        cancelLabel={t('admin.assignments.cancel', 'Cancel')}
        confirmLabel={t('admin.assignmentsView.delete', 'Delete')}
        danger
        message={t('admin.assignmentsView.deleteMessage', 'The assignment record will be deleted. Test results stay. Assignments deleted: {{n}}.', { n: confirmDelete?.ids.length ?? 0 })}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={removeAssignments}
        open={confirmDelete !== null}
        title={confirmDelete && confirmDelete.ids.length > 1 ? t('admin.assignmentsView.deleteManyTitle', 'Delete the chosen assignments?') : t('admin.assignmentsView.deleteTitle', 'Delete the assignment?')}
      />

      <dialog ref={assignDialogRef} className="admin-dialog">
        <header className="admin-dialog__header">
          <h2>{t('admin.assignments.createTitle', 'Assign course')}</h2>
          <button className="admin-dialog__close" type="button" aria-label={t('admin.assignments.close', 'Close')} onClick={() => assignDialogRef.current?.close()}>×</button>
        </header>
        {loadState.data.courses.length === 0 || loadState.data.users.length === 0 ? (
          <EmptyState
            message={t(
              'admin.assignmentsView.noData',
              'Create at least one course and user before assigning courses.',
            )}
          />
        ) : (
          <form className="admin-form" onSubmit={handleCreateAssignment}>
            <FormField id="assign-create-course" label={t('admin.assignments.course', 'Course')}>
              <select id="assign-create-course" value={courseId} onChange={(event) => setCourseId(event.target.value)}>
                {loadState.data.courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="assign-create-assign-to" label={t('admin.assignments.assignTo', 'Assign to')}>
              <select id="assign-create-assign-to" value={assignTo} onChange={(event) => setAssignTo(event.target.value as 'user' | 'group' | 'department')}>
                <option value="user">{t('admin.assignments.assignToUser', 'User')}</option>
                <option value="group">{t('admin.assignments.assignToGroup', 'Group')}</option>
                <option value="department">{t('admin.assignments.assignToDepartment', 'Department')}</option>
              </select>
            </FormField>
            {assignTo === 'user' ? (
              <FormField id="assign-create-user" label={t('admin.assignments.learner', 'Learner')}>
                <select id="assign-create-user" value={userId} onChange={(event) => setUserId(event.target.value)}>
                  {loadState.data.users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {getUserLabel(user)}
                    </option>
                  ))}
                </select>
              </FormField>
            ) : assignTo === 'group' ? (
              <FormField id="assign-create-group" label={t('admin.assignments.group', 'Group')}>
                {loadState.data.groups.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '13px', color: 'var(--color-text-muted)' }}>
                    {t('admin.assignments.noGroups', 'No groups found. Create a group first.')}
                  </p>
                ) : (
                  <select id="assign-create-group" value={groupId} onChange={(event) => setGroupId(event.target.value)}>
                    {loadState.data.groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                )}
              </FormField>
            ) : (
              <>
                <FormField id="assign-create-department" label={t('admin.assignments.department', 'Department')}>
                  {loadState.data.departments.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '13px', color: 'var(--color-text-muted)' }}>
                      {t('admin.assignments.noDepartments', 'No departments found. Create a department first.')}
                    </p>
                  ) : (
                    <select id="assign-create-department" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
                      {loadState.data.departments.map((department) => (
                        <option key={department.id} value={department.id}>
                          {department.name}
                        </option>
                      ))}
                    </select>
                  )}
                </FormField>
                <label>
                  <input
                    type="checkbox"
                    checked={includeDescendants}
                    onChange={(event) => setIncludeDescendants(event.target.checked)}
                  />
                  {' '}{t('admin.assignments.includeDescendants', 'Include sub-departments')}
                </label>
              </>
            )}
            <FormField id="assign-create-due-at" label={t('admin.assignments.dueAt', 'Due date')}>
              <input id="assign-create-due-at" value={dueAt} onChange={(event) => setDueAt(event.target.value)} type="date" />
            </FormField>
            {submitState.status === 'error' ? (
              <p className="admin-form__error" role="alert">
                {submitState.message}
              </p>
            ) : null}
            <div className="admin-form__actions">
              <button className="admin-btn admin-btn--secondary" type="button" onClick={() => assignDialogRef.current?.close()}>
                {t('admin.assignments.cancel', 'Cancel')}
              </button>
              <button className="admin-btn admin-btn--primary" type="submit" disabled={submitState.status === 'saving'}>
                {submitState.status === 'saving'
                  ? t('admin.assignments.saving', 'Saving...')
                  : t('admin.assignments.create', 'Assign course')}
              </button>
            </div>
          </form>
        )}
      </dialog>

      <dialog ref={progressDialogRef} className="admin-dialog">
        <header className="admin-dialog__header">
          <h2>{t('admin.assignments.progressTitle', 'Record progress')}</h2>
          <button className="admin-dialog__close" type="button" aria-label={t('admin.assignments.close', 'Close')} onClick={() => progressDialogRef.current?.close()}>×</button>
        </header>
        <form className="admin-form" onSubmit={handleRecordCompletion}>
          <FormField id="record-status" label={t('admin.assignments.completionStatus', 'Status')}>
            <select
              id="record-status"
              value={completionStatus}
              onChange={(event) => setCompletionStatus(event.target.value as 'in_progress' | 'completed')}
            >
              <option value="in_progress">{t('admin.assignments.inProgress', 'In progress')}</option>
              <option value="completed">{t('admin.assignments.completed', 'Completed')}</option>
            </select>
          </FormField>
          <FormField id="record-score" label={t('admin.assignments.score', 'Score (0–100)')} error={recordErrors.score}>
            <input
              id="record-score"
              aria-describedby={recordErrors.score ? 'record-score-error' : undefined}
              aria-invalid={Boolean(recordErrors.score)}
              value={score}
              onChange={(event) => { setScore(event.target.value); setRecordErrors((prev) => clearFieldError(prev, 'score')); }}
              inputMode="numeric"
            />
          </FormField>
          {submitState.status === 'error' ? (
            <p className="admin-form__error" role="alert">
              {submitState.message}
            </p>
          ) : null}
          <div className="admin-form__actions">
            <button className="admin-btn admin-btn--secondary" type="button" onClick={() => progressDialogRef.current?.close()}>
              {t('admin.assignments.cancel', 'Cancel')}
            </button>
            <button
              className="admin-btn admin-btn--primary"
              type="submit"
              disabled={submitState.status === 'saving' || !selectedCourse || !userId}
            >
              {submitState.status === 'saving'
                ? t('admin.assignments.saving', 'Saving...')
                : t('admin.assignments.recordProgress', 'Record progress')}
            </button>
          </div>
        </form>
      </dialog>
    </AdminPageLayout>
  );
}
