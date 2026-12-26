import { useTranslation } from 'react-i18next';

import type { AdminCourseSummary } from './types.js';

/** The publishing items of the «⋯» menu of a course. */
export function CourseStatusItems({ course, onStatus }: { course: AdminCourseSummary; onStatus: (status: 'draft' | 'published' | 'archived') => void }) {
  const { t } = useTranslation();
  return (
    <>
      {course.status === 'published'
        ? <button onClick={() => onStatus('draft')} role="menuitem" type="button">{t('learn.courses.menuDraft')}</button>
        : <button onClick={() => onStatus('published')} role="menuitem" type="button">{t('learn.courses.menuPublish')}</button>}
      {course.status !== 'archived' ? <button onClick={() => onStatus('archived')} role="menuitem" type="button">{t('learn.courses.menuArchive')}</button> : null}
    </>
  );
}
