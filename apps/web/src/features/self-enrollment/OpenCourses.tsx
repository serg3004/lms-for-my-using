import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { enrollSelf, type EnrollableCourse } from '../../shared/api/courses.js';
import { CARD, GRID } from '../../shared/portalUi.js';
import { Button } from '../../shared/ui.js';

/** Stage 28.10: the courses a learner may enroll into on their own; nothing is shown when there are none. */
export function OpenCourses({ courses, onEnrolled }: { courses: EnrollableCourse[]; onEnrolled: () => Promise<void> }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  if (courses.length === 0) return null;

  async function enroll(courseId: string) {
    setBusy(courseId);
    setFailed(false);
    try {
      await enrollSelf(courseId);
      await onEnrolled();
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="open-courses" style={{ marginTop: 28 }}>
      <h2 id="open-courses" style={{ fontSize: 'var(--text-lg)', margin: '0 0 4px' }}>{t('portal.enroll.title')}</h2>
      <p style={{ color: 'var(--color-text-muted)', margin: '0 0 12px' }}>{t('portal.enroll.hint')}</p>
      {failed ? <p className="admin-form__error" role="alert">{t('portal.enroll.error')}</p> : null}
      <div style={GRID}>
        {courses.map((course) => (
          <article key={course.id} style={{ ...CARD, padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 15, overflowWrap: 'anywhere' }}>{course.title}</h3>
            {course.description ? <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-muted)', overflowWrap: 'anywhere' }}>{course.description}</p> : null}
            <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-muted)' }}>{t('portal.enroll.lessons', { total: course.lessons })}</p>
            <div style={{ marginTop: 'auto' }}>
              <Button disabled={busy !== null} onClick={() => void enroll(course.id)} size="sm" type="button" variant="primary">{t('portal.enroll.action')}</Button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
