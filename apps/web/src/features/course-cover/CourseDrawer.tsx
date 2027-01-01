import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getCourse } from '../../shared/api/courses.js';
import { listLessons } from '../../shared/api/lessons.js';
import type { CourseSummary, LessonSummary } from '../../shared/api/types.js';
import { useObjectDialogs } from '../../shared/objectAccess/ObjectDialogs.js';
import { plainText } from '../../shared/RichText.js';
import { SideDrawer } from '../../shared/SideDrawer.js';
import { Badge, Button, PageState } from '../../shared/ui.js';
import { CourseCover } from '../../shared/CourseCover.js';
import { courseReadiness, groupModules } from './courseModules.js';

/** Stage 27.5: the course opened beside the list: cover, readiness for publication, modules with lessons. Access and discussion (27.15) open as windows from the footer. */
export function CourseDrawer({ courseId, onClose }: { courseId: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const [data, setData] = useState<{ course: CourseSummary; lessons: LessonSummary[] } | 'error' | null>(null);

  useEffect(() => {
    setData(null);
    if (!courseId) return;
    let live = true;
    Promise.all([getCourse(courseId), listLessons(courseId)])
      .then(([course, lessons]) => { if (live) setData({ course, lessons }); })
      .catch(() => { if (live) setData('error'); });
    return () => { live = false; };
  }, [courseId]);

  const loaded = data && data !== 'error' ? data : null;
  const objectDialogs = useObjectDialogs();
  return <><SideDrawer open={Boolean(courseId)} onClose={onClose} title={loaded?.course.title ?? t('common.courseCover.open', 'Quick view')}
    footer={courseId ? <>
      <Button variant="primary" size="sm" type="button" onClick={() => window.location.assign(`/admin/courses/${courseId}`)}>{t('common.courseCover.openEditor', 'Open the editor')}</Button>
      <Button variant="secondary" size="sm" type="button" onClick={() => objectDialogs.open({ kind: 'access', type: 'course', id: courseId, title: loaded?.course.title ?? '' })}>{t('objectDialogs.tab.access', 'Access')}</Button>
      <Button variant="secondary" size="sm" type="button" onClick={() => objectDialogs.open({ kind: 'comments', type: 'course', id: courseId, title: loaded?.course.title ?? '' })}>{t('objectDialogs.tab.comments', 'Discussion')}</Button>
    </> : undefined}>
    {data === null && <PageState variant="loading" message={t('admin.courseBuilder.loading', 'Loading course...')} />}
    {data === 'error' && <PageState variant="error" message={t('admin.courseBuilder.saveError', 'Unable to load.')} />}
    {loaded && <div style={{ display: 'grid', gap: 16 }}>
      <CourseCover color={loaded.course.color} icon={loaded.course.coverIcon} height={96} />
      {loaded.course.description && <p style={{ margin: 0 }}>{plainText(loaded.course.description)}</p>}
      <section aria-label={t('common.courseCover.readiness', 'Ready to publish')}>
        <h3 style={{ margin: '0 0 6px', fontSize: 'var(--text-sm)' }}>{t('common.courseCover.readiness', 'Ready to publish')}</h3>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4, fontSize: 'var(--text-sm)' }}>
          {courseReadiness(loaded.course, loaded.lessons).map((check) => <li key={check.key} style={{ color: check.ok ? 'var(--color-text)' : 'var(--color-text-muted)' }}>
            <span aria-hidden="true">{check.ok ? '✓' : '○'} </span>{t(`common.courseCover.check.${check.key}`, check.key)}
          </li>)}
        </ul>
      </section>
      <section aria-label={t('common.courseCover.lessonsOf', 'Modules and lessons')}>
        <h3 style={{ margin: '0 0 6px', fontSize: 'var(--text-sm)' }}>{t('common.courseCover.lessonsOf', 'Modules and lessons')}</h3>
        {groupModules(loaded.lessons).map((group) => <div key={`${group.title ?? ''}:${group.lessons[0]!.id}`} style={{ marginBottom: 8 }}>
          <div className="td-meta" style={{ fontWeight: 600 }}>{group.title ?? t('common.courseCover.noModule', 'No module')}</div>
          <ul style={{ margin: '4px 0 0', paddingInlineStart: 18 }}>
            {group.lessons.map((lesson) => <li key={lesson.id}>{lesson.title} <Badge variant={lesson.status === 'published' ? 'published' : 'draft'}>{lesson.status}</Badge></li>)}
          </ul>
        </div>)}
      </section>
    </div>}
  </SideDrawer>{objectDialogs.node}</>;
}
