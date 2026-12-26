import type { TFunction } from 'i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import type { Column } from '../../shared/ui.js';
import { TaskStatusBadge, taskMinutes } from './TaskViews.js';
import { TypeTile, typeLabel, type Task } from './taskTypes.js';

/** The columns of the list of tasks. Without `onEdit` the person may only look: no name to press and no actions. */
export function taskColumns(t: TFunction, { menu, onEdit }: { menu: (task: Task) => React.ReactNode; onEdit?: (task: Task) => void }): Column<Task>[] {
  const columns: Column<Task>[] = [
    { key: 'task', priority: 'primary', label: t('learn.task.colTask'), render: (task) => (
      <div className="lr-person"><TypeTile size={34} type={task.type} /><div>{onEdit ? <button className="lesson-cell__title" onClick={() => onEdit(task)} type="button">{task.title}</button> : <b className="lesson-cell__title">{task.title}</b>}<small>{task.slug}</small></div></div>
    ) },
    { key: 'course', priority: 'primary', label: t('learn.task.colCourse'), render: (task) => task.course.title },
    { key: 'type', priority: 'secondary', label: t('learn.task.colType'), render: (task) => <span className="lr-badge lr-badge--pri">{typeLabel(t, task.type)}</span> },
    { key: 'time', priority: 'secondary', label: t('learn.task.colTime'), render: (task) => taskMinutes(t, task) },
    { key: 'status', priority: 'secondary', label: t('learn.task.colStatus'), render: (task) => <TaskStatusBadge status={task.status} t={t} /> },
  ];
  if (!onEdit) return columns;
  return [...columns, { key: 'actions', priority: 'primary', label: '', render: (task) => (
    <div className="td-actions">
      <button className="lr-gh" onClick={() => onEdit(task)} type="button"><LineIcon name="pen" size={16} />{t('learn.task.edit')}</button>
      {menu(task)}
    </div>
  ) }];
}
