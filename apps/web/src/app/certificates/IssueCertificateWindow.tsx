import { useRef, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import { Button, EmptyState } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';

type Course = { id: string; title: string };
type User = { id: string; email: string; name?: string | null; firstName?: string; lastName?: string };
type Progress = { userId: string; courseId: string; status: string };

/** «Фамилия Имя»: the list of users has the parts of the name, not a ready one. */
export const userLabel = (user: User) => [user.lastName, user.firstName].filter(Boolean).join(' ') || user.name || user.email;

/** Stage 28.3: the window «Выдать сертификат» (reference `dlg-cert`): who, which course, and a warning when the learner has not finished it. */
export function IssueCertificateWindow({ open, onClose, courses, users, progressItems, courseId, userId, onCourse, onUser, onSubmit, state }: {
  open: boolean;
  onClose: () => void;
  courses: Course[];
  users: User[];
  progressItems: Progress[];
  courseId: string;
  userId: string;
  onCourse: (id: string) => void;
  onUser: (id: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  state: { status: 'idle' | 'saving' | 'error'; message?: string };
}) {
  const { t } = useTranslation();
  const learnerRef = useRef<HTMLSelectElement>(null);
  const empty = courses.length === 0 || users.length === 0;
  const records = progressItems.filter((item) => item.userId === userId && item.courseId === courseId);
  const finished = records.length > 0 && records.every((item) => item.status === 'completed');
  const footer = empty ? undefined : (
    <>
      <Button onClick={onClose} type="button" variant="secondary">{t('learn.cancel')}</Button>
      <Button disabled={state.status === 'saving'} form="results-issue-form" type="submit" variant="primary">
        <LineIcon name="award" size={16} /> {state.status === 'saving' ? t('admin.results.issuing', 'Issuing...') : t('learn.certs.issueBtn')}
      </Button>
    </>
  );
  return (
    <WindowFrame footer={footer} initialFocusRef={learnerRef} onClose={onClose} open={open} title={t('admin.results.issueCertTitle', 'Issue certificate')}>
      {empty ? <EmptyState message={t('admin.results.noData', 'Create at least one course and user before issuing certificates.')} /> : (
        <form id="results-issue-form" onSubmit={onSubmit}>
          <div className="lr-field">
            <label htmlFor="results-issue-user">{t('admin.results.learner', 'Learner')}</label>
            <select className="lr-input" id="results-issue-user" onChange={(event) => onUser(event.target.value)} ref={learnerRef} value={userId}>
              {users.map((user) => <option key={user.id} value={user.id}>{userLabel(user)}</option>)}
            </select>
          </div>
          <div className="lr-field">
            <label htmlFor="results-issue-course">{t('admin.results.course', 'Course')}</label>
            <select className="lr-input" id="results-issue-course" onChange={(event) => onCourse(event.target.value)} value={courseId}>
              {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
            </select>
          </div>
          {finished ? null : <div className="lr-warn" role="note"><LineIcon name="alert" size={18} /><span>{t('learn.certs.notFinished')}</span></div>}
          {state.status === 'error' ? <p className="learner-quiz__submit-error" role="alert">{state.message}</p> : null}
        </form>
      )}
    </WindowFrame>
  );
}
