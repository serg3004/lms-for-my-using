import { useTranslation } from 'react-i18next';

import type { ChecklistSchedule } from '../../shared/api/checklistSchedule.js';
import { formatDate } from '../../shared/formatDate.js';
import { Button, InlineFeedback } from '../../shared/ui.js';
import { ChecklistCheckboxOption } from '../admin-checklists/ChecklistHelpTip.js';
import { ScheduleDays } from './ScheduleDays.js';
import { ScheduleRecipients } from './ScheduleRecipients.js';
import { useSchedule } from './useSchedule.js';

/** What the saved schedule will do next and how its last run went. */
function ScheduleState({ saved }: { saved: ChecklistSchedule }) {
  const { t } = useTranslation();
  const day = (value: string) => formatDate(value, undefined, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return <>
    {saved.nextRunOn && <InlineFeedback tone="success">{t('checklists.schedule.next', { date: day(`${saved.nextRunOn}T00:00:00Z`), time: saved.time })}</InlineFeedback>}
    {saved.lastRunAt && !saved.lastFailed && <p style={{ margin: 0, fontSize: 13 }}>{t('checklists.schedule.last', { date: formatDate(saved.lastRunAt, undefined, { day: 'numeric', month: 'long' }), count: saved.lastCreated ?? 0 })}</p>}
    {saved.lastFailed && <InlineFeedback tone="error">{t('checklists.schedule.failed')}</InlineFeedback>}
  </>;
}

/** Plan 28.11 (7): «repeat on a schedule» of a sheet. Those who may assign it may set it. */
function ScheduleForm({ checklistId, published, roles }: { checklistId: string; published: boolean; roles: string[] | undefined }) {
  const { t } = useTranslation();
  const { saved, form, error, busy, done, change, toggle, save } = useSchedule(checklistId);
  const admin = !roles || roles.includes('admin');
  const manager = Boolean(roles?.includes('manager'));
  const on = form?.active === true;
  const ready = Boolean(form && form.targets.length > 0 && (form.frequency === 'monthly' || form.weekdays.length > 0) && form.time);
  return <section style={{ display: 'grid', gap: 10, minWidth: 0 }} aria-label={t('checklists.schedule.title')}>
    <ChecklistCheckboxOption label={t('checklists.schedule.title')} hint={t('checklists.schedule.hint')} checked={on} disabled={busy} onChange={toggle} />
    {error && <InlineFeedback tone="error">{error}</InlineFeedback>}
    {on && form && <>
      {!published && <InlineFeedback tone="info">{t('checklists.schedule.draft')}</InlineFeedback>}
      <ScheduleDays value={form} disabled={busy} onChange={change} />
      <ScheduleRecipients targets={form.targets} isManager={manager} withGroups={admin || manager} disabled={busy} onChange={(targets) => change({ targets })} />
      <Button type="button" disabled={busy || !ready} style={{ minHeight: 44, justifySelf: 'start' }} onClick={() => void save(form)}>{t('checklists.schedule.save')}</Button>
      {done && <InlineFeedback tone="success">{t('checklists.schedule.saved')}</InlineFeedback>}
      {saved?.active && <ScheduleState saved={saved} />}
    </>}
  </section>;
}

export function ScheduleCard({ checklistId, status, roles }: { checklistId: string; status: string; roles: string[] | undefined }) {
  // The same people as on the server: administrators, managers and instructors.
  if (roles && !roles.some((role) => role === 'admin' || role === 'manager' || role === 'instructor')) return null;
  return <ScheduleForm checklistId={checklistId} published={status === 'published'} roles={roles} />;
}
