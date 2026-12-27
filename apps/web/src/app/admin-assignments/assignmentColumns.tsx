import type { TFunction } from 'i18next';

import { CourseCover } from '../../features/course-cover/CourseCover.js';
import { formatShortDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { useRights } from '../../shared/rights.js';
import { Avatar, Button, MoreMenu, type Column } from '../../shared/ui.js';
import { daysToDue, findCourseTitle, isOpenAssignment, type AssignmentRow, type AssignmentStatus, type Course, type User } from './model.js';

export type RowHandlers = {
  progress: (row: AssignmentRow) => void;
  due: (row: AssignmentRow) => void;
  remind: (ids: string[]) => void;
  setStatus: (ids: string[], status: AssignmentStatus) => void;
  remove: (ids: string[]) => void;
};

type ColumnsInput = {
  courses: Course[];
  users: User[];
  nameOf: (row: AssignmentRow) => string;
  /** Nothing for a person who only looks (the mentor): no buttons in the rows. */
  handlers: RowHandlers | undefined;
  now: number;
  t: TFunction;
};

function LearnerCell({ row, user, name }: { row: AssignmentRow; user: User | undefined; name: string }) {
  const icon = <span aria-hidden="true" className="as-av">{user ? <Avatar firstName={user.firstName} lastName={user.lastName || undefined} /> : <LineIcon name="users" />}</span>;
  const text = <span><b>{name}</b>{user?.department ? <small>{user.department.name}</small> : null}</span>;
  return row.userId
    ? <a className="lr-person as-person" href={`/admin/employee-card?user=${encodeURIComponent(row.userId)}`}>{icon}{text}</a>
    : <span className="lr-person as-person">{icon}{text}</span>;
}

function CourseCell({ course, title, source }: { course: Course | undefined; title: string; source: string | undefined }) {
  return (
    <div className="lr-person as-coursecell">
      <span aria-hidden="true" className="as-cover"><CourseCover color={course?.color} height={44} icon={course?.coverIcon} large picture={course ? { courseId: course.id, updatedAt: course.coverUpdatedAt } : undefined} /></span>
      <span><b>{title}</b>{source ? <small>{source}</small> : null}</span>
    </div>
  );
}

function DueCell({ row, now, t }: { row: AssignmentRow; now: number; t: TFunction }) {
  if (!row.dueAt) return <>—</>;
  const days = daysToDue(row.dueAt, now);
  const hint = !isOpenAssignment(row) ? ''
    : days < 0 ? t('admin.assignmentsView.overdueDays', { count: -days, defaultValue: 'overdue by {{count}} days' })
      : days === 0 ? t('admin.assignmentsView.dueToday', 'today') : t('admin.assignmentsView.inDays', { count: days, defaultValue: 'in {{count}} days' });
  return <span className="as-duecell">{formatShortDate(row.dueAt)}{hint ? <small className={row.look === 'overdue' ? 'as-due--bad' : undefined}>{hint}</small> : null}</span>;
}

function ProgressCell({ row }: { row: AssignmentRow }) {
  if (row.percent === null) return <>—</>;
  return <span className="as-progress"><i aria-hidden="true"><b className={`as-look--${row.look}`} style={{ width: `${row.percent}%` }} /></i><strong>{row.percent}%</strong></span>;
}

function RowActions({ row, name, handlers, t }: { row: AssignmentRow; name: string; handlers: RowHandlers; t: TFunction }) {
  const open = isOpenAssignment(row);
  const mayCancel = useRights().cancelAssignments;
  return (
    <div className="as-acts">
      {row.userId ? <Button className="as-acts__progress" onClick={() => handlers.progress(row)} size="sm" type="button" variant="text"><LineIcon name="pen" size={16} /> {t('admin.assignmentsView.progressButton', 'Progress')}</Button> : null}
      <MoreMenu label={t('admin.assignmentsView.rowActions', 'Actions: {{name}}', { name })}>
        {row.userId ? <button onClick={() => handlers.progress(row)} role="menuitem" type="button">{t('admin.assignmentsView.progressWindow.title', 'Record progress')}</button> : null}
        {open ? <button onClick={() => handlers.remind([row.id])} role="menuitem" type="button">{t('admin.assignmentsView.remind', 'Remind')}</button> : null}
        {open ? <button onClick={() => handlers.due(row)} role="menuitem" type="button">{t('admin.assignmentsView.moveDue', 'Change due date')}</button> : null}
        {open && mayCancel ? <button onClick={() => handlers.setStatus([row.id], 'completed')} role="menuitem" type="button">{t('admin.assignmentsView.markDone', 'Mark as completed')}</button> : null}
        {open && mayCancel ? <button onClick={() => handlers.setStatus([row.id], 'cancelled')} role="menuitem" type="button">{t('admin.assignmentsView.cancelAssignment', 'Cancel assignment')}</button> : null}
        {row.status === 'cancelled' && mayCancel ? <button onClick={() => handlers.setStatus([row.id], 'assigned')} role="menuitem" type="button">{t('admin.assignmentsView.resume', 'Resume')}</button> : null}
        {mayCancel ? <button className="ds-menu__danger" onClick={() => handlers.remove([row.id])} role="menuitem" type="button">{t('admin.assignmentsView.delete', 'Delete')}</button> : null}
      </MoreMenu>
    </div>
  );
}

export function assignmentColumns({ courses, users, nameOf, handlers, now, t }: ColumnsInput): Column<AssignmentRow>[] {
  const byCourse = new Map(courses.map((course) => [course.id, course]));
  const byUser = new Map(users.map((user) => [user.id, user]));
  const columns: Column<AssignmentRow>[] = [
    { key: 'learner', label: t('admin.assignments.col.learner', 'Learner'), priority: 'primary', render: (row) => <LearnerCell name={nameOf(row)} row={row} user={row.userId ? byUser.get(row.userId) : undefined} /> },
    { key: 'course', label: t('admin.assignments.col.course', 'Course'), priority: 'secondary', render: (row) => <CourseCell course={byCourse.get(row.courseId)} source={row.source && row.source !== 'manual' ? t(`admin.assignmentsView.source.${row.source}`, row.source) : undefined} title={findCourseTitle(courses, row.courseId)} /> },
    { key: 'dueAt', label: t('admin.assignments.col.dueAt', 'Due date'), priority: 'secondary', render: (row) => <DueCell now={now} row={row} t={t} /> },
    { key: 'progress', label: t('admin.assignmentsView.col.progress', 'Progress'), priority: 'secondary', render: (row) => <ProgressCell row={row} /> },
    { key: 'status', label: t('admin.assignments.col.status', 'Status'), priority: 'primary', render: (row) => <span className={`as-badge as-badge--${row.look}`}>{t(`admin.assignmentsView.look.${row.look}`, row.look)}</span> },
  ];
  if (handlers) columns.push({ key: 'actions', label: '', priority: 'primary', render: (row) => <RowActions handlers={handlers} name={nameOf(row)} row={row} t={t} /> });
  return columns;
}
