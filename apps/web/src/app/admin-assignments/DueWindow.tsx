import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { updateAssignmentDue } from '../../shared/api/assignmentActions.js';
import { formatShortDate } from '../../shared/formatDate.js';
import { Avatar, Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { dayKey, type AssignmentRow, type User } from './model.js';

const QUICK_DAYS = [3, 7, 14, 30];
const DAY_MS = 86_400_000;

type Props = {
  row: AssignmentRow;
  user: User | undefined;
  name: string;
  courseTitle: string;
  onClose: () => void;
  onDone: (message: string) => void;
};

/** Stage 28.5: the window «Перенести срок» of the reference; an empty date removes the due date. */
export function DueWindow({ row, user, name, courseTitle, onClose, onDone }: Props) {
  const { t } = useTranslation();
  const [base] = useState(() => Math.max(row.dueAt ? new Date(row.dueAt).getTime() : 0, Date.now()));
  const [value, setValue] = useState(() => dayKey(base));
  const [state, setState] = useState<{ saving: boolean; error: string }>({ saving: false, error: '' });

  async function save() {
    setState({ saving: true, error: '' });
    try {
      await updateAssignmentDue(row.id, value ? new Date(`${value}T00:00:00`).toISOString() : null);
      onDone(t('admin.assignmentsView.dueMoved', 'Due date changed: {{n}}', { n: 1 }));
    } catch {
      setState({ saving: false, error: t('admin.assignmentsView.actionError', 'The action failed. Try again.') });
    }
  }

  return (
    <WindowFrame
      className="as-win as-due"
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button disabled={state.saving} onClick={() => void save()} type="button">{value ? t('admin.assignmentsView.dueWindow.move', 'Move') : t('admin.assignmentsView.clearDue', 'Remove due date')}</Button>
      </>}
      onClose={onClose}
      open
      title={t('admin.assignmentsView.dueWindow.title', 'Change due date')}
    >
      <div className="lr-at as-who">
        {user ? <Avatar firstName={user.firstName} lastName={user.lastName || undefined} size="sm" /> : null}
        <span><b>{name}</b><small>{row.dueAt ? t('admin.assignmentsView.dueWindow.now', '{{course}} · now {{date}}', { course: courseTitle, date: formatShortDate(row.dueAt) }) : t('admin.assignmentsView.dueWindow.noDue', '{{course}} · no due date', { course: courseTitle })}</small></span>
      </div>
      <label className="lr-lbl">{t('admin.assignmentsView.newDue', 'New due date')}
        <input className="lr-input" onChange={(event) => setValue(event.target.value)} type="date" value={value} />
      </label>
      <div aria-label={t('admin.assignmentsView.dueWindow.quickLabel', 'Add days')} className="lr-chips" role="group">
        {QUICK_DAYS.map((days) => <button key={days} onClick={() => setValue(dayKey(base + days * DAY_MS))} type="button">{t('admin.assignmentsView.dueWindow.quick', { count: days, defaultValue: '+{{count}} days' })}</button>)}
      </div>
      {state.error ? <p className="admin-form__error" role="alert">{state.error}</p> : null}
    </WindowFrame>
  );
}
