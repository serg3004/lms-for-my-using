import type { TFunction } from 'i18next';

import { dayKey, findCourseTitle, type AssignmentRow, type Course } from './model.js';

/** The CSV of the list as it is filtered now: the heading row and one row per assignment. */
export function exportRows(rows: AssignmentRow[], courses: Course[], nameOf: (row: AssignmentRow) => string, t: TFunction): string[][] {
  const header = [
    t('admin.assignments.col.learner', 'Learner'), t('admin.assignments.col.course', 'Course'), t('admin.assignments.col.dueAt', 'Due date'),
    t('admin.assignmentsView.col.source', 'Source'), t('admin.assignmentsView.col.progress', 'Progress'), t('admin.assignments.col.status', 'Status'),
  ];
  return [header, ...rows.map((row) => [
    nameOf(row),
    findCourseTitle(courses, row.courseId),
    row.dueAt ? dayKey(row.dueAt) : '',
    t(`admin.assignmentsView.source.${row.source ?? 'manual'}`, row.source ?? 'manual'),
    row.percent === null ? '' : `${row.percent}%`,
    t(`admin.assignmentsView.look.${row.look}`, row.look),
  ])];
}
