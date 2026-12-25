import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { TaskWindow } from '../features/task-library/TaskWindow.js';
import { TaskBoard, TaskStatusBadge, TaskToolbar, TaskTypeChips, TasksByCourse, taskMinutes } from '../features/task-library/TaskViews.js';
import { TASK_TYPES, TypeTile, typeLabel, type Task, type TaskStatus } from '../features/task-library/taskTypes.js';
import { TASK_PAGE_SIZE, useTaskList, useTaskView } from '../features/task-library/useTaskList.js';
import { OrganizationLongreadSettings, useOrganizationLongreads } from '../features/longread-settings/OrganizationLongreadSettings.js';
import { AdminPageHeader, AdminPageLayout, ConfirmDialog, type AdminNavItem } from '../shared/adminPage.js';
import { createLesson, deleteLesson, updateLesson } from '../shared/api/lessons.js';
import { FolderCreateMenu } from '../shared/folders/FolderCreateMenu.js';
import { FolderLibraryTable, type FolderLibraryActions } from '../shared/folders/FolderLibraryTable.js';
import { canAddSubfolder } from '../shared/folders/folderTree.js';
import { useLibraryFolders } from '../shared/folders/useLibraryFolders.js';
import { PageTabs } from '../shared/libraryChrome.js';
import { useToast } from '../shared/learning.js';
import { LineIcon } from '../shared/lineIcons.js';
import { Button, Menu, Pagination, type Column } from '../shared/ui.js';
import { lessonSlug } from '../shared/lessonSlug.js';

/** Stage 28.3: the tasks («Задание»): a list with folders, the same by courses, and a board by status, as in the reference. */
export function AdminLessonsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const library = useLibraryFolders('lesson');
  const libraryActions = useRef<FolderLibraryActions>(null);
  const toast = useToast();
  const [view, setView] = useTaskView();
  const folderFilter = library.status === 'loaded' ? library.id ?? 'root' : library.status === 'loading' ? 'root' : undefined;
  const openFolderId = library.status === 'loaded' ? library.id : null;
  const list = useTaskList(view, folderFilter);
  const { items, load, courses, courseId } = list;
  const [editing, setEditing] = useState<{ task: Task | null } | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const longreads = useOrganizationLongreads();
  const done = async (message: string) => { setEditing(null); toast.show(message); await Promise.all([load(), library.reload()]); };

  async function setTaskStatus(task: Task, next: TaskStatus) {
    try { await updateLesson(task.id, { status: next }); toast.show(t('learn.task.updated')); await load(); } catch { list.setFailed(true); }
  }
  async function duplicate(task: Task) {
    try {
      const copy = { organizationId: task.organizationId, title: `${task.title}${t('learn.task.copySuffix')}`.slice(0, 160), type: task.type, status: 'draft', order: task.order, ...(task.description ? { description: task.description } : {}), ...(task.durationMinutes ? { durationMinutes: task.durationMinutes } : {}), ...(task.folderId ? { folderId: task.folderId } : {}) };
      const slug = lessonSlug(`${task.slug}-copy`);
      try { await createLesson(task.courseId, { ...copy, slug }); } catch { await createLesson(task.courseId, { ...copy, slug: `${slug}-${Math.random().toString(36).slice(2, 6)}` }); }
      toast.show(t('learn.task.duplicated'));
      await Promise.all([load(), library.reload()]);
    } catch { list.setFailed(true); }
  }
  async function confirmDelete() {
    if (!deleting) return;
    try { await deleteLesson(deleting.id); setDeleting(null); toast.show(t('learn.task.deleted')); await Promise.all([load(), library.reload()]); } catch { setDeleting(null); list.setFailed(true); }
  }

  const menu = (task: Task) => (
    <Menu align="end" ariaLabel={`${t('learn.task.actions')}: ${task.title}`} buttonClassName="ds-button ds-button--text ds-button--icon" label={<LineIcon name="more" size={18} />}>
      <button onClick={() => setEditing({ task })} role="menuitem" type="button">{t('learn.task.menuEdit')}</button>
      <button onClick={() => void duplicate(task)} role="menuitem" type="button">{t('learn.task.menuDup')}</button>
      {task.status === 'published'
        ? <button onClick={() => void setTaskStatus(task, 'draft')} role="menuitem" type="button">{t('learn.task.menuDraft')}</button>
        : <button onClick={() => void setTaskStatus(task, 'published')} role="menuitem" type="button">{t('learn.task.menuPublish')}</button>}
      <button onClick={() => void setTaskStatus(task, 'archived')} role="menuitem" type="button">{t('learn.task.menuArchive')}</button>
      {libraryActions.current ? <button onClick={() => libraryActions.current?.moveItems([task.id])} role="menuitem" type="button">{t('learn.mat.move')}</button> : null}
      <button className="ds-menu__danger" onClick={() => setDeleting(task)} role="menuitem" type="button">{t('learn.task.menuDelete')}</button>
    </Menu>
  );
  const columns: Column<Task>[] = [
    { key: 'task', priority: 'primary', label: t('learn.task.colTask'), render: (task) => (
      <div className="lr-person"><TypeTile type={task.type} /><div><button className="lesson-cell__title" onClick={() => setEditing({ task })} type="button">{task.title}</button><small>{task.slug}</small></div></div>
    ) },
    { key: 'course', priority: 'primary', label: t('learn.task.colCourse'), render: (task) => task.course.title },
    { key: 'type', priority: 'secondary', label: t('learn.task.colType'), render: (task) => <span className="lr-badge lr-badge--pri">{typeLabel(t, task.type)}</span> },
    { key: 'time', priority: 'secondary', label: t('learn.task.colTime'), render: (task) => taskMinutes(t, task) },
    { key: 'status', priority: 'secondary', label: t('learn.task.colStatus'), render: (task) => <TaskStatusBadge status={task.status} t={t} /> },
    { key: 'actions', priority: 'primary', label: '', render: (task) => (
      <div className="td-actions">
        <button className="lr-gh" onClick={() => setEditing({ task })} type="button"><LineIcon name="pen" size={16} />{t('learn.task.edit')}</button>
        {menu(task)}
      </div>
    ) },
  ];

  const shownTypes = TASK_TYPES.filter((item) => item !== 'longread' || longreads.enabled);
  const navItems: AdminNavItem[] = [{ label: t('admin.lessons.title', 'Lessons'), href: '/admin/lessons', isCurrent: true }];
  const createDisabled = courses.length === 0;

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.navLink', 'Admin')} navItems={navItems}>
      <div className="hd-page lr-page lr-page--tasks">
        <PageTabs items={[{ href: '/admin/lessons', label: t('admin.lessons.tabs.tasks'), current: true }, { href: '/admin/analytics', label: t('admin.lessons.tabs.analytics') }]} />
        <AdminPageHeader
          eyebrow={t('admin.lessons.eyebrow', 'Learning content')}
          title={t('admin.lessons.title', 'Lessons')}
          subtitle={t('learn.task.subtitle')}
          action={library.data
            ? <FolderCreateMenu canCreateFolder={canAddSubfolder(library.data.folders, library.id)} itemLabel={t('learn.task.colTask')} onCreateFolder={() => libraryActions.current?.createFolder()} onCreateItem={() => { if (!createDisabled) setEditing({ task: null }); }} t={t} />
            : <Button disabled={createDisabled} type="button" onClick={() => setEditing({ task: null })}>+ {t('learn.task.winNew')}</Button>}
        />
        {list.failed && <p className="admin-form__error" role="alert">{t('admin.lessons.loadError', 'Unable to load lesson editor.')}</p>}
        <TaskToolbar courses={courses} list={list} onView={setView} t={t} view={view} />
        <TaskTypeChips counts={list.list?.typeCounts ?? {}} label={t('admin.lessons.fieldType', 'Type')} onChange={list.setType} t={t} types={shownTypes} value={list.type} />

        {view === 'list' ? (
          <FolderLibraryTable<Task>
            actionsRef={libraryActions} library={library} items={items} columns={columns} itemTitle={(task) => task.title}
            view="table" plainFolders showFolders={!list.searching}
            afterChange={() => void load()} label={t('admin.lessons.title', 'Lessons')}
            emptyMessage={t('admin.lessons.noResults', 'No lessons found.')} t={t}
            footer={<Pagination page={list.page} pageSize={TASK_PAGE_SIZE} total={list.list?.total ?? 0} onPage={list.setPage} />}
          />
        ) : null}
        {view === 'courses' ? <TasksByCourse courses={courses} items={items} menu={menu} onEdit={(task) => setEditing({ task })} t={t} /> : null}
        {view === 'board' ? <TaskBoard board={list.board} menu={menu} t={t} /> : null}

        <details className="lib-settings" open>
          <summary>{t('admin.courses.longreadSettings', 'Longread settings')}</summary>
          <OrganizationLongreadSettings feature={longreads} />
        </details>
      </div>

      {editing ? (
        <TaskWindow
          courses={courses.map((course) => ({ id: course.id, organizationId: course.organizationId, title: course.title }))}
          courseId={courseId !== 'all' ? courseId : undefined}
          folderId={openFolderId}
          longreadEnabled={longreads.enabled}
          onClose={() => setEditing(null)}
          onLongread={(id) => navigate(`/admin/lessons/${id}/longread`)}
          onSaved={(message) => void done(message)}
          task={editing.task}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null} variant="danger" title={t('learn.task.deleteTitle')} message={t('learn.task.deleteText', { title: deleting?.title ?? '' })}
        confirmLabel={t('common.delete', 'Delete')} cancelLabel={t('common.cancel', 'Cancel')} onConfirm={() => void confirmDelete()} onCancel={() => setDeleting(null)}
      />
      {toast.node}
    </AdminPageLayout>
  );
}
