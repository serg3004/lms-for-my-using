import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { AssignTargetFields } from './AssignTargetFields.js';
import { assignmentPlan, type AssignChoice } from './assignTargets.js';
import { dayKey } from './model.js';
import type { AssignmentsData } from './useAssignmentsData.js';

const TWO_WEEKS_MS = 14 * 86_400_000;

export type AssignPreset = { courseId?: string | undefined; userId?: string | undefined };

type Props = {
  data: AssignmentsData;
  preset: AssignPreset;
  folderId: string | null;
  onClose: () => void;
  onDone: (message: string) => void;
};

type Sending = Props & { choice: AssignChoice; add: string[]; due: string; notify: boolean };

/** One assignment per learner, or one for the whole group or department. Returns how many people got the course. */
async function send({ data, choice, add, due, notify, folderId }: Sending): Promise<number> {
  const course = data.courses.find((item) => item.id === choice.courseId)!;
  const common = { organizationId: course.organizationId, courseId: course.id, status: 'assigned', dueAt: new Date(`${due}T00:00:00`).toISOString(), notify, ...(folderId ? { folderId } : {}) };
  const targets = choice.target === 'users' ? add.map((userId) => ({ userId }))
    : choice.target === 'group' ? [{ groupId: choice.groupId }] : [{ departmentId: choice.departmentId, includeDescendants: choice.nested }];
  const results = await Promise.allSettled(targets.map((target) => apiRequest('/assignments', { method: 'POST', body: JSON.stringify({ ...common, ...target }) })));
  const done = results.filter((result) => result.status === 'fulfilled').length;
  if (done === 0) throw new Error('nothing assigned');
  return choice.target === 'users' ? done : add.length;
}

/** How many people will get the course, and how many already have it. */
function AssignSummary({ plan }: { plan: ReturnType<typeof assignmentPlan> }) {
  const { t } = useTranslation();
  return (
    <div className={plan.add.length > 0 ? 'as-sum' : 'as-sum as-sum--warn'} role="status">
      <LineIcon name={plan.add.length > 0 ? 'check' : 'alert'} size={18} />
      <span>{plan.add.length + plan.skipped === 0 ? t('admin.assignmentsView.assignWindow.summaryEmpty', 'Nobody is chosen yet.') : <>
        {t('admin.assignmentsView.assignWindow.summary', 'Will be assigned: {{n}}.', { n: plan.add.length })}
        {plan.skipped > 0 ? ` ${t('admin.assignmentsView.assignWindow.skipped', 'Already assigned, skipped: {{n}}', { n: plan.skipped })}` : ''}
      </>}</span>
    </div>
  );
}

/** Stage 28.5: the window «Назначить курс» of the reference. */
export function AssignWindow(props: Props) {
  const { data, preset, onClose, onDone } = props;
  const { t } = useTranslation();
  const published = data.courses.filter((course) => course.status === 'published');
  const [choice, setChoice] = useState<AssignChoice>(() => ({
    courseId: published.some((course) => course.id === preset.courseId) ? preset.courseId! : published[0]?.id ?? '',
    target: 'users', picked: new Set(preset.userId ? [preset.userId] : []), groupId: data.groups[0]?.id ?? '', departmentId: data.departments[0]?.id ?? '', nested: true,
  }));
  const [due, setDue] = useState(() => dayKey(Date.now() + TWO_WEEKS_MS));
  const [notify, setNotify] = useState(true);
  const [state, setState] = useState<{ saving: boolean; error: string }>({ saving: false, error: '' });
  const plan = assignmentPlan(data, choice);
  const ready = Boolean(choice.courseId) && (choice.target === 'users' ? plan.add.length > 0 : !plan.repeated);

  async function save() {
    if (!due || due < dayKey(Date.now())) { setState({ saving: false, error: t('admin.assignmentsView.assignWindow.duePast', 'The due date cannot be in the past') }); return; }
    setState({ saving: true, error: '' });
    try {
      const done = await send({ ...props, choice, add: plan.add, due, notify });
      const skipped = plan.skipped > 0 ? `. ${t('admin.assignmentsView.assignWindow.skipped', 'Already assigned, skipped: {{n}}', { n: plan.skipped })}` : '';
      onDone(`${t('admin.assignmentsView.assignWindow.done', 'Assigned: {{n}}', { n: done })}${skipped}`);
    } catch {
      setState({ saving: false, error: t('admin.assignmentsView.assignWindow.failed', 'The course could not be assigned. It may already be assigned.') });
    }
  }

  return (
    <WindowFrame
      className="as-win"
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button disabled={!ready || state.saving} onClick={() => void save()} type="button">
          <LineIcon name="calendar" size={16} /> {ready && plan.add.length > 0 ? t('admin.assignmentsView.assignWindow.assignN', 'Assign · {{n}}', { n: plan.add.length }) : t('admin.assignmentsView.assignWindow.assign', 'Assign')}
        </Button>
      </>}
      onClose={onClose}
      open
      title={t('admin.assignmentsView.assignWindow.title', 'Assign a course')}
      wide
    >
      <label className="lr-lbl">{t('admin.assignmentsView.assignWindow.course', 'Course')}
        <select className="lr-input" onChange={(event) => setChoice({ ...choice, courseId: event.target.value })} value={choice.courseId}>
          {published.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
        </select>
        <small>{published.length === 0 ? t('admin.assignmentsView.assignWindow.noCourses', 'Publish at least one course first.') : t('admin.assignmentsView.assignWindow.publishedOnly', 'Only published courses can be assigned.')}</small>
      </label>
      <AssignTargetFields choice={choice} data={data} onChange={(patch) => setChoice((current) => ({ ...current, ...patch }))} />
      <div className="as-grid">
        <label className="lr-lbl">{t('admin.assignmentsView.assignWindow.due', 'Due date')}
          <input className="lr-input" min={dayKey(Date.now())} onChange={(event) => setDue(event.target.value)} type="date" value={due} />
        </label>
        <label className="as-check as-check--low"><input checked={notify} onChange={(event) => setNotify(event.target.checked)} type="checkbox" />{t('admin.assignmentsView.assignWindow.notify', 'Notify learners by email')}</label>
      </div>
      <AssignSummary plan={plan} />
      {state.error ? <p className="admin-form__error" role="alert">{state.error}</p> : null}
    </WindowFrame>
  );
}
