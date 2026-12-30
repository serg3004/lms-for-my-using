import { useTranslation } from 'react-i18next';

import type { LessonSummary } from '../../shared/api/types.js';
import { formatDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { CARD } from '../../shared/portalUi.js';
import { PortalRing } from '../PortalRing.js';

type Props = {
  courseId: string;
  lessons: LessonSummary[];
  done: ReadonlySet<string>;
  dueAt: string | null;
  /** A closed course shows its lessons but leads nowhere. */
  closed: boolean;
};

const lessonHref = (id: string) => `/learn/lessons/${encodeURIComponent(id)}`;
const typeKey = (type: string) => `admin.lessons.type${type.split('_').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('')}`;

function Progress({ lessons, done, dueAt, closed }: Props) {
  const { t } = useTranslation();
  const passed = lessons.filter((lesson) => done.has(lesson.id)).length;
  const next = lessons.find((lesson) => !done.has(lesson.id));
  const percent = lessons.length ? Math.round((passed / lessons.length) * 100) : 0;

  return (
    <section aria-label={t('courseDetail.progressLabel')} style={{ ...CARD, flex: '3 1 320px', padding: 18, display: 'grid', gap: 16, alignContent: 'start' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{ flex: 1 }}><PortalRing value={percent} /></div>
        <div>
          <strong style={{ display: 'block', fontSize: 15 }}>{t('courseDetail.lessonsOf', { done: passed, total: lessons.length })}</strong>
          {dueAt ? <span style={{ color: 'var(--color-text-muted)', fontSize: 12 }}>{t('portal.due')}: {formatDate(dueAt, undefined, { dateStyle: 'short' })}</span> : null}
        </div>
      </div>
      {next && !closed ? (
        <a className="ds-button ds-button--primary" href={lessonHref(next.id)} style={{ display: 'flex', justifyContent: 'center', textAlign: 'center' }}>
          {t(passed ? 'courseDetail.continueWith' : 'courseDetail.startWith', { lesson: next.title })}
        </a>
      ) : null}
      {!next && lessons.length ? <strong style={{ color: 'var(--color-success)' }}>{t('courseDetail.courseDone')}</strong> : null}
    </section>
  );
}

function LessonRow({ lesson, number, passed, closed }: { lesson: LessonSummary; number: number; passed: boolean; closed: boolean }) {
  const { t } = useTranslation();
  const body = (
    <>
      <span aria-hidden="true" style={{ width: 28, height: 28, flex: 'none', borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 13, background: passed ? 'var(--color-success)' : 'var(--color-accent-soft)', color: passed ? 'var(--color-surface)' : 'var(--color-primary)' }}>
        {passed ? <LineIcon name="check" size={16} /> : number}
      </span>
      <span style={{ display: 'grid', minWidth: 0 }}>
        <strong style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{lesson.title}</strong>
        <small style={{ color: 'var(--color-text-muted)' }}>
          {t(typeKey(lesson.type))}{lesson.durationMinutes ? ` · ${lesson.durationMinutes} ${t('courseDetail.durationMin')}` : ''}{passed ? ` · ${t('courseDetail.statusDone')}` : ''}
        </small>
      </span>
    </>
  );
  const style = { display: 'flex', gap: 10, alignItems: 'center', minHeight: 44, padding: '8px 6px', borderRadius: 10, color: 'inherit', textDecoration: 'none' };
  return <li>{closed ? <span style={style}>{body}</span> : <a href={lessonHref(lesson.id)} style={style}>{body}</a>}</li>;
}

/** Plan 28.12: the course page of the portal — how far the person is and the lessons, each one a way in. */
export function CourseOverview(props: Props) {
  const { t } = useTranslation();
  const { courseId, lessons, done, closed } = props;

  return (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start', marginBottom: 16 }}>
      <Progress {...props} />
      <section aria-label={t('courseDetail.lessonsTitle')} style={{ ...CARD, flex: '2 1 280px', padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>{t('courseDetail.lessonsTitle')}</h2>
          <a href={`/learn/courses/${encodeURIComponent(courseId)}/lessons`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>{t('courseDetail.programTitle')}</a>
        </div>
        {lessons.length ? (
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 2 }}>
            {lessons.map((lesson, index) => <LessonRow closed={closed} key={lesson.id} lesson={lesson} number={index + 1} passed={done.has(lesson.id)} />)}
          </ol>
        ) : <p style={{ color: 'var(--color-text-muted)' }}>{t('courseDetail.noLessons')}</p>}
      </section>
    </div>
  );
}
