import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { attachChecklistTaskPhoto, getChecklistTaskPhotoBlob, resolveChecklistTask, reviewChecklistTask, type ChecklistTask } from '../../shared/api/checklistTasks.js';
import { apiErrorText } from '../../shared/apiValidationMessage.js';
import { CHECKLIST_PHOTO_ACCEPT, checklistPhotoErrorMessage, validateChecklistPhoto } from '../../shared/checklistPhoto.js';
import { Button } from '../../shared/ui.js';
import { useProtectedImage } from '../../shared/useProtectedImage.js';

const TONE: Record<ChecklistTask['status'], string> = { open: '#b45309', done: '#1d4ed8', accepted: '#166534' };

function TaskPhoto({ task, version }: { task: ChecklistTask; version: number }) {
  const { t } = useTranslation();
  const { url } = useProtectedImage(task.hasPhoto ? () => getChecklistTaskPhotoBlob(task.id) : null, `${task.id}:${version}`);
  return url ? <img src={url} alt={t('checklists.tasks.photoAlt')} style={{ maxWidth: 'min(100%, 260px)', borderRadius: 10 }} /> : null;
}

type ActionsProps = { task: ChecklistTask; busy: boolean; run: (action: () => Promise<ChecklistTask>) => Promise<void>; attach: (file: File) => void };

/** The words and buttons of whoever has the next step; nothing for everyone else. */
function TaskActions({ task, busy, run, attach }: ActionsProps) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const comment = text.trim();
  if (!task.canResolve && !task.canReview) return null;
  const label = t(task.canResolve ? 'checklists.tasks.what' : 'checklists.tasks.redo');
  return <>
    <textarea aria-label={label} placeholder={label} maxLength={1000} rows={2} value={text} disabled={busy} onChange={(event) => setText(event.target.value)} style={{ width: '100%' }} />
    {task.canResolve ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <label style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, gap: 8 }}>{t('checklists.tasks.photo')}
        <input type="file" accept={CHECKLIST_PHOTO_ACCEPT} disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) attach(file); }} />
      </label>
      <Button type="button" disabled={busy} style={{ minHeight: 44 }} onClick={() => void run(() => resolveChecklistTask(task.id, comment))}>{t('checklists.tasks.markDone')}</Button>
    </div> : <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      <Button type="button" disabled={busy} style={{ minHeight: 44 }} onClick={() => void run(() => reviewChecklistTask(task.id, { accept: true, comment: comment || undefined }))}>{t('checklists.tasks.accept')}</Button>
      <Button type="button" variant="secondary" disabled={busy || !comment} style={{ minHeight: 44 }} onClick={() => void run(() => reviewChecklistTask(task.id, { accept: false, comment }))}>{t('checklists.tasks.sendBack')}</Button>
    </div>}
  </>;
}

/** The assignee reports what was done (with a photo if it helps); a reviewer accepts it or sends it back with words. */
export function TaskCard({ task, onChanged }: { task: ChecklistTask; onChanged: (task: ChecklistTask) => void }) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoVersion, setPhotoVersion] = useState(0);
  const overdue = task.status === 'open' && new Date(task.dueAt).getTime() < Date.now();
  async function run(action: () => Promise<ChecklistTask>) {
    setBusy(true); setError(null);
    try {
      onChanged(await action());
    } catch (cause) {
      setError(apiErrorText(cause, t('checklists.tasks.error')));
    } finally {
      setBusy(false);
    }
  }
  function attach(file: File) {
    const invalid = validateChecklistPhoto(file);
    if (invalid) { setError(checklistPhotoErrorMessage(invalid, t)); return; }
    void run(() => attachChecklistTaskPhoto(task.id, file)).then(() => setPhotoVersion((value) => value + 1));
  }
  return <li style={{ display: 'grid', gap: 8, padding: 14, border: '1px solid var(--color-border)', borderLeft: `5px solid ${overdue ? 'var(--color-danger)' : TONE[task.status]}`, borderRadius: 14, background: 'var(--color-surface, #fff)' }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>
      <strong style={{ overflowWrap: 'anywhere' }}>{task.title}</strong>
      <span style={{ fontSize: 12, fontWeight: 700, color: TONE[task.status] }}>{t(`checklists.tasks.status.${task.status}`)}</span>
    </div>
    <p className="admin-form__hint" style={{ margin: 0 }}>
      {task.checklistTitle} · {task.assigneeName} · <span style={overdue ? { color: 'var(--color-danger-text)', fontWeight: 700 } : undefined}>
        {t(overdue ? 'checklists.tasks.overdue' : 'checklists.tasks.due', { date: new Date(task.dueAt).toLocaleDateString(i18n.language) })}
      </span>
    </p>
    {task.note && <p style={{ margin: 0 }}>{t('checklists.tasks.note', { note: task.note })}</p>}
    {task.reviewComment && task.status === 'open' && <p role="status" style={{ margin: 0, color: 'var(--color-danger-text)' }}>{t('checklists.tasks.returned', { comment: task.reviewComment })}</p>}
    {task.resolution && <p style={{ margin: 0 }}>{t('checklists.tasks.done', { text: task.resolution })}</p>}
    <TaskPhoto task={task} version={photoVersion} />
    <TaskActions task={task} busy={busy} run={run} attach={attach} />
    {error && <p className="admin-form__error" role="alert" style={{ margin: 0 }}>{error}</p>}
  </li>;
}
