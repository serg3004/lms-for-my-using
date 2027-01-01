import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { toCsv } from '../features/admin-users-import/importFile.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { downloadCsvFile } from '../shared/downloadCsv.js';
import type { FolderLibraryActions } from '../shared/folders/FolderLibraryTable.js';
import { canAddSubfolder } from '../shared/folders/folderTree.js';
import { useLibraryFolders } from '../shared/folders/useLibraryFolders.js';
import { LineIcon } from '../shared/lineIcons.js';
import { renderLoadGate } from '../shared/listPage.js';
import { useRights } from '../shared/rights.js';
import { Button } from '../shared/ui.js';
import { ConfirmDialog } from '../shared/ConfirmDialog.js';
import { AssignmentToolbar, AssignmentTiles, AssignmentViewsRow, type AssignmentsViewKind } from './admin-assignments/AssignmentsFilters.js';
import { AssignmentsViews } from './admin-assignments/AssignmentsViews.js';
import { assignmentColumns, type RowHandlers } from './admin-assignments/assignmentColumns.js';
import { AssignmentWindows, useAssignmentWindows } from './admin-assignments/AssignmentWindows.js';
import { exportRows } from './admin-assignments/exportRows.js';
import { EMPTY_ASSIGNMENT_FILTERS, assigneeLabel, dayKey, describeAssignments, filterAssignmentRows, findCourseTitle, type AssignmentRow } from './admin-assignments/model.js';
import { useAssignmentActions, type AssignmentActions } from './admin-assignments/useAssignmentActions.js';
import { useAssignmentsData, type AssignmentsData } from './admin-assignments/useAssignmentsData.js';
import { useUrlFilters, useUrlState } from '../shared/urlState.js';
import { afterConfirmation } from '../shared/api/confirmation.js';

type BodyProps = { data: AssignmentsData; actions: AssignmentActions; reload: () => Promise<void> };

/** Who each row is for, and the text the search looks through. */
function useNames(data: AssignmentsData) {
  const { t } = useTranslation();
  const words = {
    group: t('admin.assignments.groupAssignment', 'Group'),
    department: t('admin.assignments.departmentAssignment', 'Department'),
    nested: t('admin.assignments.includeDescendantsShort', '+ sub-departments'),
  };
  const nameOf = (row: AssignmentRow) => assigneeLabel(row, data, words);
  const labels = (row: AssignmentRow) => `${nameOf(row)} ${findCourseTitle(data.courses, row.courseId)}`;
  return { nameOf, labels };
}

function AssignmentsBody({ data, actions, reload }: BodyProps) {
  const { t } = useTranslation();
  const rights = useRights();
  const library = useLibraryFolders('assignment');
  const folders = useRef<FolderLibraryActions>(null);
  const [filters, setFilters] = useUrlFilters(EMPTY_ASSIGNMENT_FILTERS, '', 'query');
  const [view, setView] = useUrlState<AssignmentsViewKind>('view', 'list');
  const windows = useAssignmentWindows(rights.assign);
  const { nameOf, labels } = useNames(data);
  const [now] = useState(() => Date.now());
  const allRows = describeAssignments(data.assignments, data.courses, data.progressItems, now);
  const overdue = allRows.filter((row) => row.look === 'overdue').map((row) => row.id);
  const handlers: RowHandlers = { progress: windows.progress, due: windows.due, remind: actions.remind, setStatus: actions.setStatus, remove: windows.remove };
  const columns = assignmentColumns({ courses: data.courses, users: data.users, nameOf, handlers: rights.assign ? handlers : undefined, now, t });
  const visible = () => filterAssignmentRows(allRows, filters, labels);

  return (
    <div className="hd-page lr-page as-page">
      <AdminPageHeader
        eyebrow={t('admin.assignments.eyebrow', 'Learning')}
        subtitle={t('admin.assignments.subtitle', 'Who has which course, until when, and how it is going.')}
        title={t('admin.assignments.title', 'Assignments')}
        action={
          <div className="admin-header-actions">
            <Button onClick={() => afterConfirmation(() => downloadCsvFile(`assignments-${dayKey(new Date())}.csv`, toCsv(exportRows(visible(), data.courses, nameOf, t))))} type="button" variant="secondary"><LineIcon name="download" size={18} /> {t('admin.assignmentsView.export', 'Export')}</Button>
            {rights.assign && overdue.length > 0 ? <Button disabled={actions.busy} onClick={() => actions.remind(overdue)} type="button" variant="secondary"><LineIcon name="bell" size={18} /> {t('admin.assignmentsView.remindOverdue', 'Remind overdue')}</Button> : null}
            {rights.assign ? <Button onClick={() => windows.assign({})} type="button"><LineIcon name="plus" size={18} /> {t('admin.assignments.create', 'Assign course')}</Button> : null}
          </div>
        }
      />
      <AssignmentTiles filters={filters} onChange={setFilters} rows={allRows} />
      <AssignmentViewsRow filters={filters} folders={rights.assign && library.data && canAddSubfolder(library.data.folders, library.id) ? folders : undefined} onChange={setFilters} />
      <AssignmentToolbar courses={data.courses} filters={filters} onChange={setFilters} onView={setView} view={view} />
      <section aria-label={t('admin.assignments.listTitle', 'Assignments')} className="as-block">
        <h2 className="ui-visually-hidden">{t('admin.assignments.listTitle', 'Assignments')}</h2>
        <AssignmentsViews
          actions={rights.assign ? actions : undefined} allRows={allRows} columns={columns} courses={data.courses} filters={filters} folders={folders} labels={labels} library={library}
          onAssign={(courseId) => windows.assign({ courseId })} onFilters={setFilters} onRemove={windows.remove} onView={setView} reload={reload} view={view}
        />
      </section>
      <AssignmentWindows actions={actions} data={data} folderId={library.status === 'loaded' ? library.id ?? null : null} nameOf={nameOf} reload={reload} rows={allRows} windows={windows} />
      <ConfirmDialog
        busy={actions.busy}
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('admin.assignmentsView.delete', 'Delete')}
        danger
        message={t('admin.assignmentsView.deleteMessage', 'The assignment record will be deleted. Test results stay. Assignments deleted: {{n}}.', { n: windows.removing?.ids.length ?? 0 })}
        onCancel={windows.closeRemove}
        onConfirm={() => { const target = windows.removing; windows.closeRemove(); if (target) actions.remove(target.ids, target.after); }}
        open={windows.removing !== null}
        title={windows.removing && windows.removing.ids.length > 1 ? t('admin.assignmentsView.deleteManyTitle', 'Delete the chosen assignments?') : t('admin.assignmentsView.deleteTitle', 'Delete the assignment?')}
      />
    </div>
  );
}

export function AdminAssignmentCompletionPage() {
  const { t } = useTranslation();
  const { state, refresh } = useAssignmentsData();
  const actions = useAssignmentActions(refresh);
  const navItems: AdminNavItem[] = [{ label: t('admin.assignments.title', 'Assignments'), href: '/admin/assignments', isCurrent: true }];

  if (state.status !== 'loaded') {
    return renderLoadGate(state, t, { title: t('admin.assignments.title', 'Assignments'), loadingMessage: t('admin.assignments.loading', 'Loading assignment management...') });
  }
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <AssignmentsBody actions={actions} data={state.data} reload={refresh} />
      {actions.toast.node}
    </AdminPageLayout>
  );
}
