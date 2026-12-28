import type { TFunction } from 'i18next';

import { CourseCover } from '../../features/course-cover/CourseCover.js';
import { formatShortDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { plainText } from '../../shared/RichText.js';
import { Badge, Button, type Column } from '../../shared/ui.js';
import { formatRelativeDate, statusToBadgeVariant } from './helpers.js';
import type { AdminCourseSummary, CourseStatus } from './types.js';

function courseStatusLabel(t: TFunction, status: CourseStatus) {
  return status === 'published' ? t('admin.courses.status.published', 'Published')
    : status === 'archived' ? t('admin.courses.status.archived', 'Archived') : t('admin.courses.status.draft', 'Draft');
}

/** The card of the «Карточки» view: the cover, the status, the numbers of the course and the menu. */
export function CourseCard({ course, menu, t }: { course: AdminCourseSummary; menu: React.ReactNode; t: TFunction }) {
  const percent = course.stats?.completionPercent ?? 0;
  return (
    <article className="course-card">
      <a aria-hidden="true" className="course-card__cover-link" tabIndex={-1} href={`/admin/courses/${course.id}`}>
        <CourseCover color={course.color} icon={course.coverIcon} height={110} large picture={{ courseId: course.id, updatedAt: course.coverUpdatedAt }} />
      </a>
      <span className={`course-card__status course-card__status--${course.status}`}>{courseStatusLabel(t, course.status)}</span>
      <div className="course-card__menu">{menu}</div>
      <div className="course-card__body">
        <h3><a className="course-card__title" href={`/admin/courses/${course.id}`}>{course.title}</a></h3>
        <p className="course-card__text">{course.description ? plainText(course.description) : '\u00a0'}</p>
        <span aria-hidden="true" className="course-card__bar"><i style={{ width: `${percent}%` }} /></span>
        <div className="course-card__meta">
          <span title={t('learn.courses.lessons')}><LineIcon name="task" size={16} />{course._count.lessons}</span>
          <span title={t('learn.courses.assigned')}><LineIcon name="users" size={16} />{course.stats?.assigned ?? 0}</span>
          <span title={t('learn.courses.completion')}><LineIcon name="activity" size={16} />{percent}%</span>
          <time dateTime={course.updatedAt}>{formatShortDate(course.updatedAt)}</time>
        </div>
      </div>
    </article>
  );
}

type RowHandlers = {
  /** False for a person who may only read the courses. */
  author?: boolean;
  menu: (course: AdminCourseSummary) => React.ReactNode;
  onQuickView: (course: AdminCourseSummary) => void;
  onInstructors: (course: AdminCourseSummary) => void;
  onDelete?: (course: AdminCourseSummary) => void;
};

/** The columns of the table view. */
export function courseColumns(t: TFunction, handlers: RowHandlers): Column<AdminCourseSummary>[] {
  return [
    {
      key: 'course', priority: 'primary', label: t('admin.courses.col.course', 'Course'),
      render: (course) => (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div style={{ flex: 'none', width: 40, borderRadius: 8, overflow: 'hidden' }}><CourseCover color={course.color} icon={course.coverIcon} height={40} picture={{ courseId: course.id, updatedAt: course.coverUpdatedAt }} /></div>
          <div style={{ minWidth: 0 }}>
            {handlers.author === false
              ? <button className="td-title" onClick={() => handlers.onQuickView(course)} type="button">{course.title}</button>
              : <a className="td-title" href={`/admin/courses/${course.id}`}>{course.title}</a>}
            {course.description ? <div className="td-meta">{plainText(course.description).slice(0, 80)}{plainText(course.description).length > 80 ? '…' : ''}</div> : null}
          </div>
        </div>
      ),
    },
    { key: 'status', priority: 'primary', label: t('admin.courses.col.status', 'Status'), render: (course) => <Badge variant={statusToBadgeVariant(course.status)}>{courseStatusLabel(t, course.status)}</Badge> },
    { key: 'lessons', priority: 'secondary', label: t('admin.courses.col.lessons', 'Lessons'), render: (course) => course._count.lessons },
    {
      key: 'updated', priority: 'secondary', label: t('admin.courses.col.updated', 'Updated'),
      render: (course) => <span style={{ whiteSpace: 'nowrap', color: 'var(--color-text-muted)', fontSize: '13px' }}>{formatRelativeDate(course.updatedAt)}</span>,
    },
    {
      key: 'actions', priority: 'secondary', label: '',
      render: (course) => (
        <div className="td-actions">
          <Button variant="ghost" size="sm" type="button" onClick={() => handlers.onQuickView(course)}>{t('common.courseCover.open', 'Quick view')}</Button>
          {handlers.author === false ? handlers.menu(course) : <>
            <Button variant="ghost" size="sm" type="button" onClick={() => handlers.onInstructors(course)}>{t('admin.courses.instructors', 'Instructors')}</Button>
            {handlers.menu(course)}
            <Button variant="ghost" size="sm" type="button" onClick={() => window.location.assign(`/admin/courses/${course.id}`)}>✏ {t('common.edit', 'Edit')}</Button>
            {handlers.onDelete ? <Button variant="ghost" size="sm" type="button" style={{ color: 'var(--color-danger)' }} onClick={() => handlers.onDelete?.(course)}>✕</Button> : null}
          </>}
        </div>
      ),
    },
  ];
}
