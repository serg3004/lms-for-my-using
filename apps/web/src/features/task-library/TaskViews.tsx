import { useMemo } from 'react';
import type { TFunction } from 'i18next';

import { CourseCover } from '../course-cover/CourseCover.js';
import type { LessonBoard } from '../../shared/api/lessons.js';
import type { CourseSummary } from '../../shared/api/types.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Segmented } from '../../shared/learning.js';
import { SearchInput } from '../../shared/ui.js';
import { TypeTile, lookOf, statusTone, typeLabel, type Task, type TaskStatus } from './taskTypes.js';
import type { TaskView, useTaskList } from './useTaskList.js';

export function TaskStatusBadge({ status, t }: { status: string; t: TFunction }) {
  const tone = statusTone(status);
  return <span className={`lr-badge${tone ? ` lr-badge--${tone}` : ''}`}>{t(`admin.courses.status.${status}`)}</span>;
}

export const taskMinutes = (t: TFunction, task: Task) => (task.durationMinutes ? t('learn.task.minutes', { count: task.durationMinutes }) : '—');

type RowMenu = (task: Task) => React.ReactNode;

/** «По курсам»: the tasks that are on the page, grouped by the course they belong to. */
export function TasksByCourse({ items, courses, menu, onEdit, t }: { items: Task[]; courses: CourseSummary[]; menu: RowMenu; onEdit?: (task: Task) => void; t: TFunction }) {
  const groups = useMemo(() => {
    const byId = new Map<string, { id: string; title: string; tasks: Task[] }>();
    for (const task of items) {
      const group = byId.get(task.courseId) ?? { id: task.courseId, title: task.course.title, tasks: [] };
      group.tasks.push(task);
      byId.set(task.courseId, group);
    }
    return [...byId.values()];
  }, [items]);
  if (groups.length === 0) return <div className="stack" style={{ display: 'grid', gap: 20 }}><div className="lr-card"><p className="lr-empty-s">{t('admin.lessons.noResults')}</p></div></div>;
  return (
    <div className="stack" style={{ display: 'grid', gap: 20 }}>
      {groups.map((group) => {
        const course = courses.find((item) => item.id === group.id);
        return (
          <section className="lr-card" key={group.id}>
            <div className="lr-ch">
              <span className="lr-cover"><CourseCover color={course?.color} icon={course?.coverIcon} height={44} large picture={course ? { courseId: course.id, updatedAt: course.coverUpdatedAt } : undefined} /></span>
              <div><h3>{group.title}</h3><small>{t('learn.task.count', { count: group.tasks.length })}</small></div>
              <span className="lr-sp" />
              {course ? <TaskStatusBadge status={course.status} t={t} /> : null}
            </div>
            <div className="lr-cb">
              {group.tasks.map((task) => (
                <div className="lr-les" key={task.id}>
                  <TypeTile size={34} type={task.type} />
                  <div><b>{task.title}</b><small>{typeLabel(t, task.type)} · {taskMinutes(t, task)}</small></div>
                  <TaskStatusBadge status={task.status} t={t} />
                  {onEdit ? <button aria-label={t('learn.task.edit')} className="lr-gh" onClick={() => onEdit(task)} type="button"><LineIcon name="pen" size={16} /></button> : null}
                  {menu(task)}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** «Доска»: one column per status. */
export function TaskBoard({ board, menu, t }: { board: LessonBoard | null; menu: RowMenu; t: TFunction }) {
  return (
    <div className="lr-g3">
      {(board?.columns ?? []).map((column) => (
        <section className="lr-card" key={column.status}>
          <div className="lr-ch"><h3>{t(`admin.courses.status.${column.status}`)}</h3><span className={`lr-badge${statusTone(column.status) ? ` lr-badge--${statusTone(column.status)}` : ''}`}>{column.total}</span></div>
          <div className="lr-cb--pad">
            {column.items.length === 0 ? <p className="lr-empty-s">{t('learn.task.empty')}</p> : (column.items as Task[]).map((task) => (
              <div className="lr-at" key={task.id}>
                <TypeTile size={32} type={task.type} />
                <div><b>{task.title}</b><small>{task.course.title}</small></div>
                {menu(task)}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** The chips of the task kinds with how many tasks each kind holds. */
export function TaskTypeChips({ types, value, counts, onChange, label, t }: { types: readonly string[]; value: string; counts: Record<string, number>; onChange: (next: string) => void; label: string; t: TFunction }) {
  const chip = (key: string) => (
    <button aria-pressed={value === key} key={key} onClick={() => onChange(key)} type="button">
      {key === 'all' ? <>{t('admin.lessons.allTypes')}<em>{counts.all ?? 0}</em></> : <><LineIcon name={lookOf(key).icon} />{typeLabel(t, key)}<em>{counts[key] ?? 0}</em></>}
    </button>
  );
  return <div aria-label={label} className="lr-chips" role="group">{chip('all')}{types.map((item) => chip(item))}</div>;
}

/** The search, the course and status filters and the switch of the views above the tasks. */
export function TaskToolbar({ list, courses, view, onView, t }: {
  list: Pick<ReturnType<typeof useTaskList>, 'query' | 'setQuery' | 'courseId' | 'setCourseId' | 'status' | 'setStatus'>;
  courses: CourseSummary[];
  view: TaskView;
  onView: (next: TaskView) => void;
  t: TFunction;
}) {
  return (
    <div className="lib-toolbar">
      <SearchInput value={list.query} onChange={list.setQuery} placeholder={t('admin.lessons.searchPlaceholder', 'Find lesson')} />
      <select aria-label={t('admin.lessons.course', 'Course')} className="lib-select" onChange={(event) => list.setCourseId(event.target.value)} value={list.courseId}>
        <option value="all">{t('admin.lessons.allCourses', 'All courses')}</option>
        {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
      </select>
      <select aria-label={t('admin.lessons.col.status', 'Status')} className="lib-select" onChange={(event) => list.setStatus(event.target.value as 'all' | TaskStatus)} value={list.status}>
        <option value="all">{t('admin.courses.allStatuses', 'All statuses')}</option>
        {(['draft', 'published', 'archived'] as const).map((value) => <option key={value} value={value}>{t(`admin.courses.status.${value}`)}</option>)}
      </select>
      <Segmented label={t('learn.task.colTask')} onChange={onView} options={[{ value: 'list', label: t('learn.task.viewList'), icon: 'list' }, { value: 'courses', label: t('learn.task.viewCourses'), icon: 'layers' }, { value: 'board', label: t('learn.task.viewBoard'), icon: 'grid' }]} value={view} />
    </div>
  );
}
