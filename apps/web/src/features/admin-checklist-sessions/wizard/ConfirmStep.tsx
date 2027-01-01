import type { TFunction } from 'i18next';
import { formatDate } from '../../../shared/formatDate.js';
import { InlineFeedback } from '../../../shared/ui.js';
import { formatParticipantName, toSessionScheduledAt } from '../domain.js';
import type { SessionWizard } from './useSessionWizard.js';

type Props = { w: SessionWizard; t: TFunction };

const when = { dateStyle: 'medium', timeStyle: 'short' } as const;

function SharedSummary({ w, t }: Props) {
  const { mode, scheduledAt, durationMinutes, timezone } = w.schedule;
  return <>
    <dt>{t('admin.checklists.sessions.wizard.whenLabel', 'When')}</dt>
    <dd>{mode === 'now' ? t('admin.checklists.sessions.wizard.startNow', 'Start now') : formatDate(toSessionScheduledAt(scheduledAt)!, undefined, { ...when, timeZone: timezone })}</dd>
    <dt>{t('admin.checklists.sessions.wizard.durationMinutes', 'Duration in minutes (optional)')}</dt>
    <dd>{durationMinutes || t('admin.checklists.sessions.wizard.durationNotSet', 'Not specified')}</dd>
  </>;
}

function IndividualSummary({ w, t }: Props) {
  const { individual, timezone } = w.schedule;
  return <>
    <p>{t('admin.checklists.sessions.wizard.timezone', 'Timezone: {{timezone}}', { timezone })}</p>
    <ul>
      {individual?.map((schedule) => (
        <li key={schedule.learnerId}>
          <strong>{formatParticipantName(w.learners.selected.get(schedule.learnerId)!)}</strong>{' — '}
          {formatDate(schedule.scheduledAt, undefined, { ...when, timeZone: schedule.timezone })}{' · '}
          {schedule.durationMinutes === null
            ? t('admin.checklists.sessions.wizard.durationNotSet', 'Not specified')
            : t('admin.checklists.sessions.wizard.durationValue', '{{minutes}} min', { minutes: schedule.durationMinutes })}
        </li>
      ))}
    </ul>
  </>;
}

export function ConfirmStep({ w, t }: Props) {
  const observer = w.observer.selected;
  const shared = w.schedule.grouping === 'shared';
  return <div>
    {w.submitError && <InlineFeedback tone="error">{w.submitError}</InlineFeedback>}
    <dl>
      <dt>{t('admin.checklists.sessions.wizard.observerLabel', 'Observer')}</dt>
      <dd>{observer ? formatParticipantName(observer) : '—'}</dd>
      <dt>{t('admin.checklists.sessions.wizard.learnersLabel', 'Employees')}</dt>
      <dd>{w.learners.selected.size}</dd>
      <dt>{t('admin.checklists.sessions.wizard.checklistLabel', 'Checklist')}</dt>
      <dd>{w.checklist.selected?.title ?? '—'}</dd>
      {shared && <SharedSummary w={w} t={t} />}
    </dl>
    {!shared && <IndividualSummary w={w} t={t} />}
  </div>;
}
