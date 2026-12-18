import { useTranslation } from 'react-i18next';

import { distributionByCourse, type AssignmentRow, type Course } from './model.js';

type Props = {
  rows: AssignmentRow[];
  courses: Course[];
  onShowList: (courseId: string) => void;
  onAssignMore: (courseId: string) => void;
};

/** Stage 27.10: one card per course with the split of its assignments by status. */
export function AssignmentsByCourse({ rows, courses, onShowList, onAssignMore }: Props) {
  const { t } = useTranslation();
  const cards = distributionByCourse(rows, courses);
  if (cards.length === 0) return <p className="admin-form__hint">{t('admin.assignments.empty', 'No assignments found.')}</p>;
  return (
    <div className="as-courses">
      {cards.map(({ course, total, parts }) => (
        <section className="as-course" key={course.id}>
          <h3>{course.title}</h3>
          <small>{t('admin.assignmentsView.learnersCount', 'Assignments: {{n}}', { n: total })}</small>
          <div aria-label={t('admin.assignmentsView.distribution', 'Split by status')} className="as-course__bar" role="img">
            {parts.map((part) => <i className={`as-look as-look--${part.look}`} key={part.look} style={{ flex: part.count }} title={`${t(`admin.assignmentsView.look.${part.look}`, part.look)}: ${part.count}`} />)}
          </div>
          <ul className="as-course__legend">
            {parts.map((part) => <li key={part.look}><i className={`as-look as-look--${part.look}`} /> {t(`admin.assignmentsView.look.${part.look}`, part.look)} <b>{part.count}</b></li>)}
          </ul>
          <div className="as-course__actions">
            <button className="ds-button ds-button--secondary ds-button--sm" onClick={() => onShowList(course.id)} type="button">{t('admin.assignmentsView.showList', 'Show list')}</button>
            <button className="ds-button ds-button--text ds-button--sm" onClick={() => onAssignMore(course.id)} type="button">+ {t('admin.assignmentsView.assignMore', 'Assign more')}</button>
          </div>
        </section>
      ))}
    </div>
  );
}
