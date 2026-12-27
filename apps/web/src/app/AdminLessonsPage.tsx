import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { TaskWindow } from '../features/task-library/TaskWindow.js';
import { taskColumns } from '../features/task-library/taskColumns.js';
import { TaskBoard, TaskToolbar, TaskTypeChips, TasksByCourse } from '../features/task-library/TaskViews.js';
import { TASK_TYPES, type Task, type TaskStatus } from '../features/task-library/taskTypes.js';
import { TASK_PAGE_SIZE, useTaskList, useTaskView } from '../features/task-library/useTaskList.js';
import { LongreadSettingsPanel, useOrganizationLongreads } from '../features/longread-settings/OrganizationLongreadSettings.js';
import { AdminPageHeader, AdminPageLayout, ConfirmDialog, type AdminNavItem } from '../shared/adminPage.js';
import { deleteLesson, updateLesson } from '../shared/api/lessons.js';
import { FolderCreateMenu } from '../shared/folders/FolderCreateMenu.js';
import { FolderLibraryTable, type FolderLibraryActions } from '../shared/folders/FolderLibraryTable.js';
import { canAddSubfolder } from '../shared/folders/folderTree.js';
import { useLibraryFolders } from '../shared/folders/useLibraryFolders.js';
import { PageTabs } from '../shared/libraryChrome.js';
import { useToast } from '../shared/learning.js';
import { LineIcon } from '../shared/lineIcons.js';
import { Button, Menu, Pagination } from '../shared/ui.js';
import { useRights, when } from '../shared/rights.js';
import { copyTask } from './admin-lessons/copyTask.js';
import { TaskBatchActions } from './admin-lessons/TaskBatchActions.js';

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
  const rights = useRights();
  const [editing, setEditing] = useState<{ task: Task | null } | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const longreads = useOrganizationLongreads();
  const done = async (message: string) => { setEditing(null); toast.show(message); await Promise.all([load(), library.reload()]); };

  async function setTaskStatus(task: Task, next: TaskStatus) {
    try { await updateLesson(task.id, { status: next }); toast.show(t('learn.task.updated')); await load(); } catch { list.setFailed(true); }
  }
  async function duplicate(task: Task) {
    try {
      await copyTask(task, t('learn.task.copySuffix'));
      toast.show(t('learn.task.duplicated'));
      await Promise.all([load(), library.reload()]);
    } catch { list.setFailed(true); }
  }
  async function confirmDelete() {
    if (!deleting) return;
    try { await deleteLesson(deleting.id); setDeleting(null); toast.show(t('learn.task.deleted')); await Promise.all([load(), library.reload()]); } catch { setDeleting(null); list.setFailed(true); }
  }

  const menu = (task: Task) => when(rights.author, (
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
  ));
  const columns = taskColumns(t, { menu, onEdit: when(rights.author, (task: Task) => setEditing({ task })) });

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
          action={when(rights.author, library.data
            ? <FolderCreateMenu canCreateFolder={canAddSubfolder(library.data.folders, library.id)} itemLabel={t('learn.task.colTask')} onCreateFolder={() => libraryActions.current?.createFolder()} onCreateItem={() => { if (!createDisabled) setEditing({ task: null }); }} t={t} />
            : <Button disabled={createDisabled} type="button" onClick={() => setEditing({ task: null })}>+ {t('learn.task.winNew')}</Button>)}
        />
        {list.failed && <p className="admin-form__error" role="alert">{t('admin.lessons.loadError', 'Unable to load lesson editor.')}</p>}
        <TaskToolbar courses={courses} list={list} onView={setView} t={t} view={view} />
        <TaskTypeChips counts={list.list?.typeCounts ?? {}} label={t('admin.lessons.fieldType', 'Type')} onChange={list.setType} t={t} types={shownTypes} value={list.type} />

        {view === 'list' ? (
          <FolderLibraryTable<Task>
            actionsRef={libraryActions} library={library} items={items} columns={columns} itemTitle={(task) => task.title}
            view="table" plainFolders showFolders={!list.searching}
            afterChange={() => void load()} label={t('admin.lessons.title', 'Lessons')}
            emptyMessage={t('admin.lessons.noResults', 'No lessons found.')} t={t} itemBatchActions={when(rights.author, (tasks: Task[], clear: () => void) => <TaskBatchActions clear={clear} reload={load} say={toast.show} tasks={tasks} />)}
            footer={<Pagination page={list.page} pageSize={TASK_PAGE_SIZE} total={list.list?.total ?? 0} onPage={list.setPage} />}
          />
        ) : null}
        {view === 'courses' ? <TasksByCourse courses={courses} items={items} menu={menu} onEdit={when(rights.author, (task: Task) => setEditing({ task }))} t={t} /> : null}
        {view === 'board' ? <TaskBoard board={list.board} menu={menu} t={t} /> : null}

        <LongreadSettingsPanel feature={longreads} />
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
