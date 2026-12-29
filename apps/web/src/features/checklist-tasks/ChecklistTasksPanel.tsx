import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listChecklistTasks, type ChecklistTask } from '../../shared/api/checklistTasks.js';
import { TaskCard } from './TaskCard.js';

/** Plan 28.11 (6): the tasks a person holds or has to accept. Nothing is drawn while there are none. */
export function ChecklistTasksPanel() {
  const { t } = useTranslation();
  const titleId = useId();
  const [tasks, setTasks] = useState<ChecklistTask[]>([]);
  useEffect(() => {
    let live = true;
    // The tasks are an extra of the page: without them the checklists themselves still work.
    Promise.resolve(listChecklistTasks()).then((found) => { if (live && Array.isArray(found)) setTasks(found); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (tasks.length === 0) return null;
  const changed = (task: ChecklistTask) => setTasks((current) => current.map((entry) => (entry.id === task.id ? task : entry)));
  const waiting = tasks.filter((task) => task.status !== 'accepted');
  const accepted = tasks.filter((task) => task.status === 'accepted');
  const list = (entries: ChecklistTask[]) => <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>{entries.map((task) => <TaskCard key={task.id} task={task} onChanged={changed} />)}</ul>;
  return <section aria-labelledby={titleId} style={{ display: 'grid', gap: 10, margin: '16px 0' }}>
    <h2 id={titleId} style={{ margin: 0, fontSize: '1.125rem' }}>{t('checklists.tasks.title', { count: waiting.length })}</h2>
    {list(waiting)}
    {accepted.length > 0 && <details><summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer' }}>{t('checklists.tasks.accepted', { count: accepted.length })}</summary>{list(accepted)}</details>}
  </section>;
}
