import { useTranslation } from 'react-i18next';

import type { Task, TaskStatus } from '../../features/task-library/taskTypes.js';
import { updateLesson } from '../../shared/api/lessons.js';
import { Button } from '../../shared/ui.js';

/** «Опубликовать» and «В архив» for the marked tasks; what did not change is named, the rest is done. */
export function TaskBatchActions({ tasks, clear, say, reload }: {
  tasks: Task[];
  clear: () => void;
  say: (text: string, tone?: 'error') => void;
  reload: () => Promise<void>;
}) {
  const { t } = useTranslation();

  async function setStatus(next: TaskStatus) {
    const results = await Promise.allSettled(tasks.filter((task) => task.status !== next).map((task) => updateLesson(task.id, { status: next })));
    const failed = results.filter((result) => result.status === 'rejected').length;
    if (failed > 0) say(t('learn.task.bulkFailed', { count: failed }), 'error');
    else say(t('learn.task.updated'));
    await reload();
  }

  function run(next: TaskStatus) {
    void setStatus(next);
    clear();
  }

  return (
    <>
      <Button onClick={() => run('published')} size="sm" type="button" variant="secondary">{t('learn.task.menuPublish')}</Button>
      <Button onClick={() => run('archived')} size="sm" type="button" variant="secondary">{t('learn.task.menuArchive')}</Button>
    </>
  );
}
