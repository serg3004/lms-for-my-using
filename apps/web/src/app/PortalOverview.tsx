import { useTranslation } from 'react-i18next';

import { formatDate } from '../shared/formatDate.js';
import { getCourseLessonsHref } from '../shared/learnerRoutes.js';
import { Bar, ButtonLink, CARD, PortalIcon } from '../shared/portalUi.js';
import { averageProgress, pickContinueCourse, type PortalCourse } from '../shared/portalCourses.js';
import { PortalRing } from './PortalRing.js';

const faint = 'color-mix(in srgb, var(--color-text-muted) 60%, var(--color-text))';

function Continue({ course }: { course: PortalCourse | null | undefined }) {
  const { t } = useTranslation();
  return (
    <div style={{ background: 'var(--color-accent-soft)', borderRadius: 12, padding: 14, display: 'grid', gap: 8 }}>
      <span style={{ color: faint, fontSize: 12 }}>{t('portal.home.continueTitle')}</span>
      {course ? (
        <>
          <strong>{course.title}</strong>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1 }}><Bar status={course.status} value={course.percentage} /></div>
            <span style={{ fontSize: 13 }}>{course.percentage}%</span>
          </div>
          {course.dueAt ? <span style={{ fontSize: 13, color: faint }}>{t('portal.due')} <span style={{ color: course.status === 'overdue' ? 'var(--color-danger)' : 'var(--color-text)', fontWeight: 700 }}>{formatDate(course.dueAt, undefined, { dateStyle: 'short' })}</span></span> : null}
          <ButtonLink block href={getCourseLessonsHref(course.id)} primary>{t('portal.continue')}</ButtonLink>
        </>
      ) : <span>{t('portal.home.nothingToContinue')}</span>}
    </div>
  );
}

/** Plan 28.12: overall progress with the course to go on with, and four numbers that open their lists. */
export function PortalOverview({ courses, certificates }: { courses: PortalCourse[]; certificates: number }) {
  const { t } = useTranslation();
  const count = (status: PortalCourse['status']) => courses.filter((course) => course.status === status).length;
  const done = count('done');
  const tiles = [
    { icon: 'clock' as const, tone: 'var(--color-primary)', value: courses.length - done - count('overdue'), label: t('portal.status.progress'), href: '/learn/courses?status=progress' },
    { icon: 'bell' as const, tone: 'var(--color-danger)', value: count('overdue'), label: t('portal.status.overdue'), href: '/learn/courses?status=overdue' },
    { icon: 'check' as const, tone: 'var(--color-success)', value: done, label: t('portal.status.done'), href: '/learn/courses?status=done' },
    { icon: 'ribbon' as const, tone: 'var(--color-warning)', value: certificates, label: t('portal.home.certificates'), href: '/learn/certificates' },
  ];

  return (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 22 }}>
      <section aria-label={t('portal.home.overall')} style={{ ...CARD, flex: '3 1 320px', padding: 18, display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ flex: 1 }}><PortalRing value={averageProgress(courses)} /></div>
          <div>
            <strong style={{ display: 'block', fontSize: 15 }}>{t('portal.home.overall')}</strong>
            <span style={{ color: 'var(--color-text-muted)', fontSize: 12 }}>{t('portal.home.ofCourses', { done, total: courses.length })}</span>
          </div>
        </div>
        <Continue course={pickContinueCourse(courses)} />
      </section>
      <div style={{ flex: '2 1 280px', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
        {tiles.map((tile) => (
          <a href={tile.href} key={tile.label} style={{ ...CARD, padding: 14, display: 'grid', gap: 2, alignContent: 'start', color: 'inherit', textDecoration: 'none' }}>
            <span style={{ color: tile.tone }}><PortalIcon name={tile.icon} size={20} /></span>
            <strong style={{ fontSize: 26 }}>{tile.value}</strong>
            <span style={{ color: 'var(--color-text-muted)', fontSize: 12 }}>{tile.label}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
