import { useTranslation } from 'react-i18next';

import type { EmployeeOverview } from '../../shared/api/employeeCard.js';
import { formatDate } from '../../shared/formatDate.js';
import { KpiRow, StatusBadge } from '../../shared/learning.js';
import { Avatar, ProgressBar } from '../../shared/ui.js';

const day = (value: string) => formatDate(value, undefined, { day: '2-digit', month: '2-digit', year: 'numeric' });

/** The purple banner of the card: avatar, position and department, the name, the roles and the contacts. */
export function CardBanner({ subject }: { subject: EmployeeOverview['subject'] }) {
  const { t } = useTranslation();
  return (
    <section aria-label={[subject.lastName, subject.firstName].filter(Boolean).join(' ')} className="person-banner">
      <div>
        <Avatar firstName={subject.firstName} lastName={subject.lastName ?? undefined} size="lg" />{' '}
        <span>
          <small>{[subject.position, subject.department].filter(Boolean).join(' · ') || t('people.card.noPlace')}</small>
          <h2>{[subject.lastName, subject.firstName, subject.middleName].filter(Boolean).join(' ')}</h2>
          <em>{subject.roles.map((role) => t(`admin.roles.options.${role}`, role)).join(', ')}</em>
        </span>
      </div>
      <span className="person-banner__contacts">
        {subject.email ? <span>{subject.email}</span> : null}
        {subject.phone ? <span>{subject.phone}</span> : null}
      </span>
    </section>
  );
}

/** The four numbers under the banner. */
export function CardNumbers({ counts }: { counts: EmployeeOverview['counts'] }) {
  const { t } = useTranslation();
  return (
    <div aria-label={t('people.card.kpiLabel')} role="group">
      <KpiRow items={[
        { key: 'assigned', icon: 'book', tone: 'info', value: counts.assigned, label: t('people.card.kpiAssigned') },
        { key: 'completed', icon: 'check', tone: 'ok', value: counts.completed, label: t('people.card.kpiDone') },
        { key: 'overdue', icon: 'bell', tone: 'bad', value: counts.overdue, label: t('people.card.kpiOverdue') },
        { key: 'score', icon: 'chart', tone: 'warn', value: counts.averageScore ?? '—', label: t('people.card.kpiScore') },
      ]} />
    </div>
  );
}

type Course = EmployeeOverview['courses'][number];
const stateOf = (course: Course) => (course.status === 'open' ? (course.progress > 0 ? 'progress' : 'assigned') : course.status);
const TONES = { assigned: 'info', progress: 'warn', done: 'ok', overdue: 'bad', cancelled: 'mute' } as const;

/** «Курсы»: every assignment with its progress and status. */
export function CardCourses({ courses }: { courses: EmployeeOverview['courses'] }) {
  const { t } = useTranslation();
  return (
    <section className="lr-card">
      <div className="lr-ch"><h3>{t('people.card.courses')}</h3></div>
      <div className="lr-cb">
        {courses.length === 0 ? <p className="people-empty">{t('people.card.noCourses')}</p> : courses.map((course) => (
          <div className="ucr ucr--course" key={course.assignmentId} title={course.dueAt ? t('people.card.due', { date: day(course.dueAt) }) : undefined}>
            <b>{course.title}</b>
            <ProgressBar label={course.title} value={course.progress} />
            <StatusBadge tone={TONES[stateOf(course)]}>{t(`people.card.status.${stateOf(course)}`)}</StatusBadge>
          </div>
        ))}
      </div>
    </section>
  );
}

/** «История»: what happened to the person, newest first. */
export function CardHistory({ history }: { history: EmployeeOverview['history'] }) {
  const { t } = useTranslation();
  return (
    <section className="lr-card">
      <div className="lr-ch"><h3>{t('people.card.history')}</h3></div>
      <div className="lr-cb">
        {history.length === 0 ? <p className="people-empty">{t('people.card.noHistory')}</p> : history.map((event, index) => (
          <div className="ucr" key={`${event.kind}-${event.at}-${index}`}>
            <small>{day(event.at)}</small>
            <span>{t(`people.card.event.${event.kind}`, { title: event.title, score: event.score ?? 0 })}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
