import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { addCourseInstructor, listCourseInstructors, removeCourseInstructor, type CourseInstructor } from '../../shared/api/courses.js';
import type { PaginatedResponse, UserSummary } from '../../shared/api/types.js';
import { ModalDialog } from '../../shared/listPage.js';
import { formatUserName, usersAvailableToAdd } from './model.js';
import type { AdminCourseSummary } from './types.js';

function AddInstructorRow({ candidates, value, onPick, onAdd, t }: { candidates: Array<{ id: string; firstName: string; lastName: string | null; email: string }>; value: string; onPick: (id: string) => void; onAdd: () => void; t: TFunction }) {
  return (
    <div className="admin-membership-add">
      <select onChange={(event) => onPick(event.target.value)} value={value}>
        <option value="">{t('admin.courses.selectInstructor', 'Select a user…')}</option>
        {candidates.map((user) => <option key={user.id} value={user.id}>{formatUserName(user)}</option>)}
      </select>
      <button className="admin-btn admin-btn--sm admin-btn--primary" disabled={!value} onClick={onAdd} type="button">{t('admin.courses.addInstructor', 'Add')}</button>
    </div>
  );
}

type LoadState = { status: 'idle' | 'loading' | 'error'; message?: string };

/** The people of the organization and the instructors of the course, loaded when a course is opened. */
function useCourseTeam(courseId: string | null) {
  const { t } = useTranslation();
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [instructors, setInstructors] = useState<CourseInstructor[]>([]);
  const [state, setState] = useState<LoadState>({ status: 'idle' });
  useEffect(() => {
    if (!courseId) return;
    let cancelled = false;
    setState({ status: 'loading' });
    void Promise.all([apiRequest<PaginatedResponse<UserSummary>>('/users?pageSize=200').then((res) => res.items), listCourseInstructors(courseId)])
      .then(([loadedUsers, loadedInstructors]) => {
        if (cancelled) return;
        setUsers(loadedUsers);
        setInstructors(loadedInstructors);
        setState({ status: 'idle' });
      })
      .catch(() => { if (!cancelled) setState({ status: 'error', message: t('admin.courses.instructorsLoadError', 'Unable to load course instructors.') }); });
    return () => { cancelled = true; };
  }, [courseId, t]);
  return { users, instructors, setInstructors, state, setState };
}

/** The instructors of one course: who teaches it, add and remove. */
export function InstructorsDialog({ course, onClose }: { course: AdminCourseSummary | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { users, instructors, setInstructors, state, setState } = useCourseTeam(course?.id ?? null);
  const [addId, setAddId] = useState('');
  const saveError = t('admin.courses.saveError', 'Failed to create course. Try again.');

  async function change(action: () => Promise<CourseInstructor[]>) {
    try {
      setInstructors(await action());
      setAddId('');
    } catch {
      setState({ status: 'error', message: saveError });
    }
  }

  return (
    <ModalDialog
      closeGlyph="✕"
      closeLabel={t('common.close', 'Close')}
      onClose={onClose}
      open={course !== null}
      title={course ? t('admin.courses.instructorsDialogTitle', 'Instructors: {{title}}', { title: course.title }) : ''}
    >
      <div className="admin-form">
        {state.status === 'error' ? <p className="admin-form__error" role="alert">{state.message}</p> : null}
        <section className="admin-membership-section">
          <ul className="admin-membership-list">
            {instructors.length === 0 ? (
              <li className="admin-membership-list__empty">{t('admin.courses.noInstructors', 'No instructors assigned.')}</li>
            ) : instructors.map((instructor) => (
              <li key={instructor.id}>
                <span>{formatUserName(instructor)}</span>
                <button className="admin-btn admin-btn--sm admin-btn--secondary" onClick={() => course && void change(() => removeCourseInstructor(course.id, instructor.id))} type="button">
                  {t('admin.courses.removeInstructor', 'Remove')}
                </button>
              </li>
            ))}
          </ul>
          <AddInstructorRow candidates={usersAvailableToAdd(users, instructors.map((item) => item.id))} onAdd={() => course && addId && void change(() => addCourseInstructor(course.id, addId))} onPick={setAddId} t={t} value={addId} />
        </section>
        <div className="admin-form__actions">
          <button className="admin-btn admin-btn--secondary" onClick={onClose} type="button">{t('common.close', 'Close')}</button>
        </div>
      </div>
    </ModalDialog>
  );
}
