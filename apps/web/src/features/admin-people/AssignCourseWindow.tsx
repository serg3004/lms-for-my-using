import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { createAssignment } from '../../shared/api/assignments.js';
import { listCourses } from '../../shared/api/courses.js';
import type { CourseSummary } from '../../shared/api/types.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { Button, Input } from '../../shared/ui.js';
import type { PersonOption } from './usePeopleChoice.js';

/** Stage 28.4: «Назначить курс» on the card of a person: a course and an optional date, then the assignment is created. */
export function AssignCourseWindow({ person, onClose, onDone }: { person: PersonOption; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const [courses, setCourses] = useState<CourseSummary[] | null>(null);
  const [courseId, setCourseId] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listCourses({ pageSize: 200 })
      .then((result) => { if (active) setCourses(result.items.filter((course) => course.status === 'published')); })
      .catch(() => { if (active) { setCourses([]); setProblem(t('people.assign.loadFailed')); } });
    return () => { active = false; };
  }, [t]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!courseId) { setProblem(t('people.assign.pickCourse')); return; }
    setBusy(true);
    setProblem(null);
    try {
      await createAssignment({ organizationId: person.organizationId, courseId, userId: person.id, ...(due ? { dueAt: new Date(`${due}T23:59`).toISOString() } : {}) });
      onDone();
    } catch {
      setProblem(t('people.assign.failed'));
      setBusy(false);
    }
  }

  return (
    <WindowFrame
      footer={<><Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button><Button disabled={busy} form="people-assign-form" type="submit">{t('people.assign.submit')}</Button></>}
      onClose={onClose}
      open
      title={t('people.assign.title')}
    >
      <form className="admin-form" id="people-assign-form" onSubmit={(event) => void submit(event)}>
        <p>{t('people.assign.text', { name: person.name })}</p>
        <div className="admin-form__field">
          <label htmlFor="people-assign-course">{t('people.assign.course')}</label>
          <select className="lib-select" disabled={courses === null} id="people-assign-course" onChange={(event) => setCourseId(event.target.value)} value={courseId}>
            <option value="">{courses === null ? t('people.assign.loading') : t('people.assign.choose')}</option>
            {courses?.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </div>
        <Input label={t('people.assign.due')} onChange={(event) => setDue(event.target.value)} type="date" value={due} />
        {problem ? <p className="admin-form__error" role="alert">{problem}</p> : null}
      </form>
    </WindowFrame>
  );
}
