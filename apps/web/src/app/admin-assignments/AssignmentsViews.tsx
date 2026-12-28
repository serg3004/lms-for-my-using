import { type RefObject, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FolderLibraryTable, type FolderLibraryActions } from '../../shared/folders/FolderLibraryTable.js';
import type { LibraryFolders } from '../../shared/folders/useLibraryFolders.js';
import { formatDate } from '../../shared/formatDate.js';
import { NumberPager } from '../../shared/numberPager.js';
import { useRights } from '../../shared/rights.js';
import { Button, DataTable, type Column } from '../../shared/ui.js';
import { AssignmentsByCourse } from './AssignmentsByCourse.js';
import { AssignmentsCalendar } from './AssignmentsCalendar.js';
import type { AssignmentsViewKind } from './AssignmentsFilters.js';
import { filterAssignmentRows, findCourseTitle, type AssignmentFilters, type AssignmentRow, type Course } from './model.js';
import type { AssignmentActions } from './useAssignmentActions.js';

const PER_PAGE = 10;

export type ViewsProps = {
  view: AssignmentsViewKind;
  onView: (view: AssignmentsViewKind) => void;
  filters: AssignmentFilters;
  onFilters: (filters: AssignmentFilters) => void;
  courses: Course[];
  allRows: AssignmentRow[];
  labels: (row: AssignmentRow) => string;
  columns: Column<AssignmentRow>[];
  library: LibraryFolders;
  folders: RefObject<FolderLibraryActions | null>;
  /** Nothing for a person who only looks (the mentor): no folders, no selection. */
  actions: AssignmentActions | undefined;
  reload: () => unknown;
  onRemove: (ids: string[], after: () => void) => void;
  onAssign: (courseId: string) => void;
};

function useRowDetails(courses: Course[]) {
  const { t } = useTranslation();
  const label = (row: AssignmentRow) => `${t('courses.details')}: ${findCourseTitle(courses, row.courseId)}`;
  return { label: t('courses.details'), expandLabel: label, collapseLabel: label };
}

/** The list, ten a page: with folders and a selection for those who assign, a plain table for those who only look. */
function ListView(props: ViewsProps & { rows: AssignmentRow[] }) {
  const { rows, filters, columns, library, actions, courses } = props;
  const { t } = useTranslation();
  const details = useRowDetails(courses);
  const [picked, setPage] = useState({ key: '', page: 1 });
  const key = JSON.stringify(filters);
  const openFolderId = library.status === 'loaded' ? library.id : null;
  const inFolder = library.data && actions ? rows.filter((row) => (row.folderId ?? null) === openFolderId || filters.query !== '') : rows;
  const page = Math.min(picked.key === key ? picked.page : 1, Math.max(1, Math.ceil(inFolder.length / PER_PAGE)));
  const slice = inFolder.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const filtered = Object.values(filters).some(Boolean);
  const empty = filtered ? t('admin.assignmentsView.emptyFiltered', 'No assignments found. Change the filters or reset them.') : t('admin.assignments.empty', 'No assignments found.');
  const pager = <NumberPager onPage={(next) => setPage({ key, page: next })} page={page} perPage={PER_PAGE} total={inFolder.length} />;
  const title = t('admin.assignments.listTitle', 'Assignments');

  if (!library.data || !actions) return <><DataTable<AssignmentRow> columns={columns} emptyMessage={empty} keyExtractor={(row) => row.id} label={title} responsiveDetails={details} rows={slice} />{pager}</>;
  return (
    <FolderLibraryTable<AssignmentRow>
      actionsRef={props.folders} afterChange={() => void props.reload()} columns={columns} emptyMessage={empty} footer={pager}
      itemBatchActions={(chosen, clear) => <BulkActions actions={actions} chosen={chosen} clear={clear} onRemove={props.onRemove} />}
      items={slice} itemTitle={(row) => findCourseTitle(courses, row.courseId)} label={title} library={library} plainFolders showFolders={page === 1 && !filters.query} t={t}
    />
  );
}

function BulkActions({ actions, chosen, clear, onRemove }: { actions: AssignmentActions; chosen: AssignmentRow[]; clear: () => void; onRemove: ViewsProps['onRemove'] }) {
  const { t } = useTranslation();
  const ids = chosen.map((row) => row.id);
  const mayCancel = useRights().cancelAssignments;
  return <>
    <Button disabled={actions.busy} onClick={() => actions.remind(ids, clear)} type="button" variant="secondary">{t('admin.assignmentsView.remind', 'Remind')}</Button>
    <Button disabled={actions.busy} onClick={() => actions.shiftDue(chosen, 7, clear)} type="button" variant="secondary">{t('admin.assignmentsView.bulkDue', 'Move due date by 7 days')}</Button>
    {mayCancel ? <>
      <Button disabled={actions.busy} onClick={() => actions.setStatus(ids, 'cancelled', clear)} type="button" variant="secondary">{t('admin.assignmentsView.cancelBulk', 'Cancel')}</Button>
      <Button disabled={actions.busy} onClick={() => onRemove(ids, clear)} type="button" variant="danger">{t('admin.assignmentsView.delete', 'Delete')}</Button>
    </> : null}
    <Button onClick={clear} type="button" variant="text">{t('admin.assignmentsView.clearSelection', 'Clear selection')}</Button>
  </>;
}

/** The calendar of due dates with the list of the picked day under it. */
function CalendarView(props: ViewsProps & { rows: AssignmentRow[] }) {
  const { filters, onFilters, allRows, rows, columns, courses, labels } = props;
  const { t } = useTranslation();
  const details = useRowDetails(courses);
  const [monthOffset, setMonthOffset] = useState(0);
  const dayTitle = filters.day ? t('admin.assignmentsView.dueOn', 'Due on {{date}}', { date: formatDate(`${filters.day}T12:00:00`) }) : '';
  return (
    <>
      <AssignmentsCalendar monthOffset={monthOffset} onMonth={setMonthOffset} onPick={(day) => onFilters({ ...filters, day })} pickedDay={filters.day} rows={filterAssignmentRows(allRows, { ...filters, day: '' }, labels)} />
      {filters.day ? <>
        <h3>{dayTitle}</h3>
        <DataTable<AssignmentRow> columns={columns} emptyMessage={t('admin.assignmentsView.nothingOnDay', 'Nothing is assigned for this day.')} keyExtractor={(row) => row.id} label={dayTitle} responsiveDetails={details} rows={rows} />
      </> : null}
    </>
  );
}

export function AssignmentsViews(props: ViewsProps) {
  const { view, filters, allRows, labels, courses } = props;
  const rows = filterAssignmentRows(allRows, filters, labels);
  if (view === 'calendar') return <CalendarView {...props} rows={rows} />;
  if (view === 'course') return <AssignmentsByCourse courses={courses} onAssignMore={props.onAssign} onShowList={(courseId) => { props.onFilters({ ...filters, courseId }); props.onView('list'); }} rows={rows} />;
  return <ListView {...props} rows={rows} />;
}
