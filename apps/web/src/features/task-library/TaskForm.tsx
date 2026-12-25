import type { TFunction } from 'i18next';

import { lessonSlug } from '../../shared/lessonSlug.js';
import type { TaskCourse, TaskDraft } from './taskSave.js';
import { TASK_STATUSES, TypeTile, typeLabel, type Task, type TaskStatus, type TaskType } from './taskTypes.js';

/** The fields of the window of a task. */
export function TaskForm({ draft, patch, task, courses, types, titleRef, t }: {
  draft: TaskDraft;
  patch: (next: Partial<TaskDraft>) => void;
  task: Task | null;
  courses: readonly TaskCourse[];
  types: readonly TaskType[];
  titleRef: React.RefObject<HTMLInputElement | null>;
  t: TFunction;
}) {
  const locked = task !== null;
  return (
    <>
      <div className="lr-field">
        <span>{t('learn.task.fType')}</span>
        <div className="lr-tgrid">
          {types.map((item) => (
            <button aria-pressed={draft.type === item} className="lr-tt" disabled={task?.type === 'longread' && item !== 'longread'} key={item} onClick={() => patch({ type: item })} type="button">
              <TypeTile size={36} type={item} />
              <b>{typeLabel(t, item)}</b>
            </button>
          ))}
        </div>
      </div>
      <div className="lr-fgrid">
        <div className="lr-field" style={{ gridColumn: '1 / -1' }}><label htmlFor="task-title">{t('learn.task.fName')}</label>
          <input className="lr-input" id="task-title" ref={titleRef} maxLength={160} onChange={(event) => patch({ title: event.target.value, ...(draft.slugEdited || locked ? {} : { slug: lessonSlug(event.target.value) }) })} placeholder={t('learn.task.fNamePh')} value={draft.title} />
        </div>
        <div className="lr-field"><label htmlFor="task-course">{t('learn.task.fCourse')}</label>
          <select className="lr-input" disabled={locked} id="task-course" onChange={(event) => patch({ course: event.target.value })} value={draft.course}>
            {courses.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </div>
        <div className="lr-field"><label htmlFor="task-slug">{t('learn.task.fSlug')}</label>
          <input className="lr-input" disabled={locked} id="task-slug" onChange={(event) => patch({ slug: event.target.value, slugEdited: true })} placeholder={t('learn.task.fSlugPh')} value={draft.slug} />
        </div>
        <div className="lr-field"><label htmlFor="task-min">{t('learn.task.fMinutes')}</label>
          <input className="lr-input" id="task-min" max={600} min={1} onChange={(event) => patch({ minutes: event.target.value })} type="number" value={draft.minutes} />
        </div>
        <div className="lr-field"><label htmlFor="task-order">{t('learn.task.fOrder')}</label>
          <input className="lr-input" id="task-order" min={0} onChange={(event) => patch({ order: event.target.value })} placeholder={t('learn.task.fOrderPh')} type="number" value={draft.order} />
        </div>
        <div className="lr-field"><label htmlFor="task-status">{t('learn.task.fStatus')}</label>
          <select className="lr-input" id="task-status" onChange={(event) => patch({ status: event.target.value as TaskStatus })} value={draft.status}>
            {TASK_STATUSES.map((item) => <option key={item} value={item}>{t(`admin.courses.status.${item}`)}</option>)}
          </select>
        </div>
        <div className="lr-field" style={{ gridColumn: '1 / -1' }}><label htmlFor="task-desc">{t('learn.task.fDesc')}</label>
          <textarea className="lr-input" id="task-desc" onChange={(event) => patch({ description: event.target.value })} placeholder={t('learn.task.fDescPh')} value={draft.description} />
        </div>
      </div>
    </>
  );
}
