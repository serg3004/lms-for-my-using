import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { TaskForm } from './TaskForm.js';
import { draftProblem, initialDraft, saveDraft, saveErrorText, type TaskCourse, type TaskDraft } from './taskSave.js';
import { TASK_TYPES, type Task } from './taskTypes.js';

/** Stage 28.3: the window «Создать задание» / «Редактировать задание» (reference `dlg-task`): the type, the course, the time, the order, the status. */
export function TaskWindow({ task, courses, courseId, folderId, longreadEnabled, onClose, onSaved, onLongread }: {
  task: Task | null;
  courses: readonly TaskCourse[];
  courseId?: string;
  folderId: string | null;
  longreadEnabled: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
  onLongread: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => initialDraft(task, courses, courseId));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const patch = (next: Partial<TaskDraft>) => setDraft((current) => ({ ...current, ...next }));
  const types = TASK_TYPES.filter((item) => item !== 'longread' || longreadEnabled || task?.type === 'longread');

  async function submit() {
    const problem = draftProblem(draft, t);
    setError(problem ?? '');
    if (problem) return;
    setBusy(true);
    try {
      const createdId = await saveDraft(draft, task, courses, folderId);
      if (!task && !createdId) return;
      if (createdId && draft.type === 'longread') onLongread(createdId);
      onSaved(task ? t('learn.task.updated') : t('learn.task.created'));
    } catch (failure) {
      setError(saveErrorText(failure, t));
    } finally { setBusy(false); }
  }

  return (
    <WindowFrame
      initialFocusRef={titleRef}
      onClose={onClose}
      open
      title={task ? t('learn.task.winEdit') : t('learn.task.winNew')}
      wide
      footer={<>
        <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
        <Button type="button" disabled={busy} onClick={() => void submit()}>{task ? t('learn.task.btnSave') : t('learn.task.btnCreate')}</Button>
      </>}
    >
      <TaskForm courses={courses} draft={draft} patch={patch} task={task} titleRef={titleRef} t={t} types={types} />
      {error ? <p className="admin-form__error" role="alert">{error}</p> : null}
    </WindowFrame>
  );
}
