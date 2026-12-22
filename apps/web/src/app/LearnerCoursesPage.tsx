import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader } from '../shared/adminPage.js';
import { CourseCard, GRID } from '../shared/portalUi.js';
import { PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { loadPortalCourses, type PortalCourseStatus } from './portalCourses.js';

type StatusFilter = 'all' | PortalCourseStatus;

export function LearnerCoursesPage() {
  const { t } = useTranslation();
  const { state: loadState } = useAsyncData(
    () => loadPortalCourses(),
    [t],
    { unauthenticated: t('courses.sessionExpired'), error: t('portal.courses.loadError') },
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  if (loadState.status === 'loading') {
    return <PageState message={t('portal.courses.loading')} variant="loading" />;
  }

  if (loadState.status !== 'loaded') {
    return (
      <PageState
        title={t('portal.courses.title')}
        message={loadState.message}
        variant="error"
        action={loadState.status === 'unauthenticated' ? <a href="/login">{t('login.navLink')}</a> : undefined}
      />
    );
  }

  const courses = loadState.data;
  const shown = courses.filter((course) => statusFilter === 'all' || course.status === statusFilter);

  return (
    <>
      <AdminPageHeader eyebrow={t('portal.eyebrow')} subtitle={t('portal.courses.subtitle')} title={t('portal.courses.title')} />
      <div style={{ margin: '0 0 16px' }}>
        <select
          aria-label={t('portal.courses.filterAll')}
          onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          style={{ border: '1px solid var(--color-border)', background: 'var(--color-surface)', borderRadius: 10, padding: '9px 12px', width: 'auto', color: 'var(--color-text)' }}
          value={statusFilter}
        >
          <option value="all">{t('portal.courses.filterAll')}</option>
          <option value="progress">{t('portal.status.progress')}</option>
          <option value="overdue">{t('portal.status.overdue')}</option>
          <option value="done">{t('portal.status.done')}</option>
        </select>
      </div>
      {shown.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 16 }}>
          <strong>{t('portal.courses.empty')}</strong>
          <p style={{ color: 'var(--color-text-muted)', margin: '8px 0 0' }}>{t('portal.courses.emptyHint')}</p>
        </div>
      ) : (
        <div style={GRID}>{shown.map((course) => <CourseCard course={course} key={course.id} />)}</div>
      )}
    </>
  );
}
