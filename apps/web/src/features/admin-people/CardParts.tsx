import { useTranslation } from 'react-i18next';

import type { EmployeeOverview } from '../../shared/api/employeeCard.js';
import { formatDate } from '../../shared/formatDate.js';
import { Avatar, Badge, ProgressBar } from '../../shared/ui.js';

const day = (value: string) => formatDate(value, undefined, { dateStyle: 'medium' });

/** The purple banner of the card: avatar, position and department, the name, the roles and the contacts. */
export function CardBanner({ subject }: { subject: EmployeeOverview['subject'] }) {
  const { t } = useTranslation();
  return (
    <section aria-label={[subject.lastName, subject.firstName].filter(Boolean).join(' ')} className="person-banner">
      <Avatar firstName={subject.firstName} lastName={subject.lastName ?? undefined} size="lg" />
      <div className="person-banner__text">
        <small>{[subject.position, subject.department].filter(Boolean).join(' · ') || t('people.card.noPlace')}</small>
        <h2>{[subject.lastName, subject.firstName, subject.middleName].filter(Boolean).join(' ')}</h2>
        <em>{subject.roles.map((role) => t(`admin.roles.options.${role}`, role)).join(', ')}</em>
      </div>
      <div className="person-banner__contacts">
        {subject.email ? <span>{subject.email}</span> : null}
        {subject.phone ? <span>{subject.phone}</span> : null}
      </div>
    </section>
  );
}

/** The four numbers under the banner. */
export function CardNumbers({ counts }: { counts: EmployeeOverview['counts'] }) {
  const { t } = useTranslation();
  const items: Array<[string, string, number | string]> = [
    ['kpiAssigned', 'assigned', counts.assigned], ['kpiDone', 'completed', counts.completed], ['kpiOverdue', 'overdue', counts.overdue], ['kpiScore', 'score', counts.averageScore ?? '—'],
  ];
  return (
    <div aria-label={t('people.card.kpiLabel')} className="lib-kpis" role="group">
      {items.map(([label, key, value]) => <div className="lib-kpi lib-kpi--still" key={key}><b>{value}</b><span>{t(`people.card.${label}`)}</span></div>)}
    </div>
  );
}

/** «Курсы»: every assignment with its status, progress and due date. */
export function CardCourses({ courses }: { courses: EmployeeOverview['courses'] }) {
  const { t } = useTranslation();
  return (
    <section className="admin-card">
      <h2>{t('people.card.courses')}</h2>
      {courses.length === 0 ? <p className="people-empty">{t('people.card.noCourses')}</p> : <ul className="people-list">{courses.map((course) => (
        <li key={course.assignmentId}>
          <div className="people-list__head"><strong>{course.title}</strong><Badge variant={course.status === 'overdue' ? 'overdue' : course.status === 'done' ? 'done' : 'neutral'}>{t(`people.card.status.${course.status}`)}</Badge></div>
          <ProgressBar label={course.title} value={course.progress} />
          {course.dueAt ? <small>{t('people.card.due', { date: day(course.dueAt) })}</small> : null}
        </li>
      ))}</ul>}
    </section>
  );
}

/** «История»: what happened to the person, newest first. */
export function CardHistory({ history }: { history: EmployeeOverview['history'] }) {
  const { t } = useTranslation();
  return (
    <section className="admin-card">
      <h2>{t('people.card.history')}</h2>
      {history.length === 0 ? <p className="people-empty">{t('people.card.noHistory')}</p> : <ul className="people-list">{history.map((event, index) => (
        <li className="people-list__event" key={`${event.kind}-${event.at}-${index}`}>
          <small>{day(event.at)}</small>
          <span>{t(`people.card.event.${event.kind}`, { title: event.title, score: event.score ?? 0 })}</span>
        </li>
      ))}</ul>}
    </section>
  );
}
