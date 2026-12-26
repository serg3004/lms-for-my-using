import { useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { formatShortDate } from '../../shared/formatDate.js';
import { Avatar, Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import type { AssignmentRow, Course, User } from './model.js';

type Props = {
  row: AssignmentRow;
  user: User | undefined;
  name: string;
  course: Course | undefined;
  /** The final score recorded before, if any. */
  recorded: number | null;
  /** The person may issue certificates (the mentor may not). */
  canCertify: boolean;
  onClose: () => void;
  onDone: (message: string, tone?: 'error') => void;
};

/** The person, their course and its due date. */
function Who({ user, name, course, dueAt }: { user: User | undefined; name: string; course: string; dueAt: string | null }) {
  const { t } = useTranslation();
  return (
    <div className="lr-at as-who">
      {user ? <Avatar firstName={user.firstName} lastName={user.lastName || undefined} /> : null}
      <span><b>{name}</b><small>{dueAt ? t('admin.assignmentsView.progressWindow.course', '{{course}} · due {{date}}', { course, date: formatShortDate(dueAt) }) : course}</small></span>
    </div>
  );
}

/** The share of the course the person has passed. */
function Share({ percent, slider, onChange }: { percent: number; slider: RefObject<HTMLInputElement | null>; onChange: (value: number) => void }) {
  const { t } = useTranslation();
  return (
    <label className="lr-lbl">{t('admin.assignmentsView.progressWindow.share', 'Course completed, %')}
      <span className="as-range">
        <input max={100} min={0} onChange={(event) => onChange(Number(event.target.value))} ref={slider} step={5} type="range" value={percent} />
        <b>{percent}%</b>
      </span>
    </label>
  );
}

type FinalScoreProps = { score: string; certify: boolean; canCertify: boolean; onScore: (value: string) => void; onCertify: (value: boolean) => void };

/** Shown when the course is completed in full: the final score and whether to issue a certificate. */
function FinalScore({ score, certify, canCertify, onScore, onCertify }: FinalScoreProps) {
  const { t } = useTranslation();
  return (
    <div className="as-grid">
      <label className="lr-lbl">{t('admin.assignmentsView.progressWindow.score', 'Final score')}
        <input className="lr-input" max={100} min={0} onChange={(event) => onScore(event.target.value)} placeholder="80" type="number" value={score} />
      </label>
      {canCertify ? <label className="as-check as-check--low"><input checked={certify} onChange={(event) => onCertify(event.target.checked)} type="checkbox" />{t('admin.assignmentsView.progressWindow.certificate', 'Issue a certificate')}</label> : null}
    </div>
  );
}

/** Stage 28.5: the window «Записать прогресс» of the reference. */
export function ProgressWindow({ row, user, name, course, recorded, canCertify, onClose, onDone }: Props) {
  const { t } = useTranslation();
  const [percent, setPercent] = useState(row.percent ?? 0);
  const [score, setScore] = useState(recorded === null ? '' : String(recorded));
  const [certify, setCertify] = useState(true);
  const [state, setState] = useState<{ saving: boolean; error: string }>({ saving: false, error: '' });
  const full = percent >= 100;
  // The reference starts on the slider, not on the score under it.
  const slider = useRef<HTMLInputElement>(null);
  const courseTitle = course?.title ?? row.courseId;

  async function save() {
    const value = score.trim() === '' ? undefined : Number(score);
    if (full && value !== undefined && !(Number.isInteger(value) && value >= 0 && value <= 100)) {
      setState({ saving: false, error: t('admin.assignmentsView.progressWindow.scoreRange', 'The score is a number from 0 to 100') });
      return;
    }
    setState({ saving: true, error: '' });
    try {
      await apiRequest(`/assignments/${encodeURIComponent(row.id)}/progress`, { method: 'PATCH', body: JSON.stringify({ percent, ...(full && value !== undefined ? { score: value } : {}) }) });
    } catch {
      setState({ saving: false, error: t('admin.assignments.progressError', 'Unable to record course completion progress.') });
      return;
    }
    if (full && certify && canCertify && course) await issue(course);
    else onDone(t('admin.assignmentsView.progressWindow.saved', 'Progress recorded'));
  }

  async function issue(target: Course) {
    try {
      await apiRequest('/certificates', { method: 'POST', body: JSON.stringify({ organizationId: target.organizationId, courseId: target.id, userId: row.userId }) });
      onDone(t('admin.assignmentsView.progressWindow.certified', 'Course completed, certificate issued'));
    } catch {
      onDone(t('admin.assignmentsView.progressWindow.certFailed', 'Progress recorded, but the certificate could not be issued'), 'error');
    }
  }

  return (
    <WindowFrame
      className="as-win"
      initialFocusRef={slider}
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button disabled={state.saving} onClick={() => void save()} type="button">{t('common.save', 'Save')}</Button>
      </>}
      onClose={onClose}
      open
      title={t('admin.assignmentsView.progressWindow.title', 'Record progress')}
    >
      <Who course={courseTitle} dueAt={row.dueAt} name={name} user={user} />
      <Share onChange={setPercent} percent={percent} slider={slider} />
      {full
        ? <FinalScore canCertify={canCertify} certify={certify} onCertify={setCertify} onScore={setScore} score={score} />
        : <p className="lr-msg">{t('admin.assignmentsView.progressWindow.hint', 'At 100% the course is marked as completed.')}</p>}
      {state.error ? <p className="admin-form__error" role="alert">{state.error}</p> : null}
    </WindowFrame>
  );
}
