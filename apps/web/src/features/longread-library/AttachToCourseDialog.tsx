import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listCourses } from '../../shared/api/courses.js';
import { attachLongread } from '../../shared/api/longreads.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { Dialog } from '../../shared/ui.js';

/**
 * PR 551: "Use this longread in a course": a course is chosen from the list, courses that already use the longread are not
 * offered. The longread becomes a lesson of the course; nothing is copied, so a later edit shows in every course.
 */
export function AttachToCourseDialog({ longread, usedCourseIds, onClose, onAttached }: {
  longread: { id: string; title: string } | null; usedCourseIds: string[]; onClose: () => void; onAttached: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [courses, setCourses] = useState<{ id: string; title: string }[] | null>(null);
  const [courseId, setCourseId] = useState('');
  const [required, setRequired] = useState(true);
  const [state, setState] = useState<'idle' | 'saving' | 'error' | 'failed' | 'used'>('idle');

  useEffect(() => {
    if (!longread) return;
    let current = true;
    setCourseId(''); setRequired(true); setState('idle'); setCourses(null);
    void listCourses({ pageSize: 100 }).then((page) => { if (current) setCourses(page.items.map(({ id: value, title }) => ({ id: value, title }))); }).catch(() => { if (current) setState('failed'); });
    return () => { current = false; };
  }, [longread]);

  const offered = (courses ?? []).filter((course) => !usedCourseIds.includes(course.id));
  async function attach() {
    if (!longread || !courseId) return;
    setState('saving');
    try { await attachLongread(longread.id, { courseId, required }); onAttached(); }
    catch (cause) { setState(cause instanceof ApiClientError && cause.status === 409 ? 'used' : 'error'); }
  }

  return (
    <Dialog open={longread !== null} onClose={onClose} labelledBy={`${id}-title`} className="admin-dialog">
      <div className="admin-dialog__header">
        <h2 id={`${id}-title`}>{t('admin.longreadList.attachTitle', { title: longread?.title ?? '' })}</h2>
        <button className="admin-dialog__close" type="button" aria-label={t('common.close', 'Close')} onClick={onClose}>✕</button>
      </div>
      <div className="admin-form">
        {state === 'failed' ? <p className="admin-form__error" role="alert">{t('admin.longreadList.attachLoadError', 'Unable to load the courses.')}</p>
          : courses && offered.length === 0 ? <p className="admin-form__hint">{t('admin.longreadList.attachNone', 'There is no course left to use it in.')}</p>
          : <>
            <label htmlFor={`${id}-course`}>{t('admin.longreadList.attachCourse', 'Course')}</label>
            <select id={`${id}-course`} value={courseId} onChange={(event) => setCourseId(event.target.value)}>
              <option value="">{t('admin.longreadList.attachChoose', 'Choose a course')}</option>
              {offered.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
            </select>
            <label><input type="checkbox" checked={required} onChange={(event) => setRequired(event.target.checked)} /> {t('admin.longreadList.attachRequired', 'Required lesson')}</label>
            <p className="admin-form__hint">{t('admin.longreadList.attachHint', 'The longread is not copied: a change shows in every course that uses it.')}</p>
          </>}
        {(state === 'error' || state === 'used') && <p className="admin-form__error" role="alert">{state === 'used' ? t('admin.longreadList.attachUsed', 'The course already uses this longread.') : t('admin.longreadList.attachError', 'Unable to use the longread in the course.')}</p>}
        <div className="admin-form__actions">
          <button className="admin-btn admin-btn--secondary" type="button" onClick={onClose}>{t('common.cancel', 'Cancel')}</button>
          <button className="admin-btn admin-btn--primary" type="button" disabled={!courseId || state === 'saving'} onClick={() => void attach()}>{t('admin.longreadList.attach', 'Use in course')}</button>
        </div>
      </div>
    </Dialog>
  );
}
