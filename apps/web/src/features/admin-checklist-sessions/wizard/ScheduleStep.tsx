import type { TFunction } from 'i18next';
import type { ChecklistGeolocationPolicy } from '../../../shared/api/types.js';
import { Select } from '../../../shared/ui.js';
import { formatParticipantName } from '../domain.js';
import { SessionDurationInput, SessionTimeInput } from './ScheduleInputs.js';
import type { SessionWizard } from './useSessionWizard.js';

type Props = { w: SessionWizard; t: TFunction };

const SCHEDULE_OPTION_STYLE = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, cursor: 'pointer' } as const;
const SCHEDULE_RADIO_STYLE = { width: 16, height: 16, minHeight: 16, margin: 0, flexShrink: 0 } as const;

function Option({ checked, name, label, onChoose }: { checked: boolean; name: string; label: string; onChoose: () => void }) {
  return <label style={SCHEDULE_OPTION_STYLE}>
    <input style={SCHEDULE_RADIO_STYLE} checked={checked} name={name} onChange={onChoose} type="radio" />
    {label}
  </label>;
}

function SharedSchedule({ w, t }: Props) {
  const { mode, setMode, scheduledAt, setScheduledAt, durationMinutes, setDurationMinutes, timezone } = w.schedule;
  return <>
    <Option checked={mode === 'now'} name="scheduleMode" label={t('admin.checklists.sessions.wizard.startNow', 'Start now')} onChoose={() => setMode('now')} />
    <Option checked={mode === 'later'} name="scheduleMode" label={t('admin.checklists.sessions.wizard.scheduleLater', 'Schedule for later')} onChoose={() => setMode('later')} />
    {mode === 'later' && (
      <>
        <SessionTimeInput onChange={setScheduledAt} t={t} value={scheduledAt} />
        {/* PR 303: only shown when there's an actual future instant to disambiguate --
            "Start now" has nothing for a timezone to clarify. */}
        <p>{t('admin.checklists.sessions.wizard.timezone', 'Timezone: {{timezone}}', { timezone })}</p>
      </>
    )}
    <SessionDurationInput onChange={setDurationMinutes} t={t} value={durationMinutes} />
  </>;
}

function IndividualSchedules({ w, t }: Props) {
  const { timezone, draftFor, updateDraft } = w.schedule;
  return <div style={{ display: 'grid', gap: 12 }}>
    <p>{t('admin.checklists.sessions.wizard.individualHint', 'Set a date and time for every employee. Duration is optional, from 1 to 1440 minutes.')}</p>
    <p>{t('admin.checklists.sessions.wizard.timezone', 'Timezone: {{timezone}}', { timezone })}</p>
    {[...w.learners.selected.values()].map((learner) => {
      const draft = draftFor(learner.id);
      return (
        <fieldset key={learner.id} style={{ display: 'grid', gap: 12, border: '1px solid var(--color-border)', borderRadius: 8, padding: 12, minWidth: 0 }}>
          <legend>{formatParticipantName(learner)}</legend>
          <SessionTimeInput onChange={(value) => updateDraft(learner.id, { scheduledAt: value })} t={t} value={draft.scheduledAt} />
          <SessionDurationInput onChange={(value) => updateDraft(learner.id, { durationMinutes: value })} t={t} value={draft.durationMinutes} />
        </fieldset>
      );
    })}
  </div>;
}

export function ScheduleStep({ w, t }: Props) {
  const { grouping, setGrouping, locationPolicy, setLocationPolicy } = w.schedule;
  return <div>
    <fieldset hidden={w.importMode} style={{ margin: '0 0 16px', border: 0, padding: 0 }}>
      <legend>{t('admin.checklists.sessions.wizard.scheduleGrouping', 'Employee schedules')}</legend>
      <Option checked={grouping === 'shared'} name="scheduleGrouping" label={t('admin.checklists.sessions.wizard.scheduleShared', 'Same for everyone')} onChoose={() => setGrouping('shared')} />
      <Option checked={grouping === 'individual'} name="scheduleGrouping" label={t('admin.checklists.sessions.wizard.scheduleIndividual', 'Set each separately')} onChoose={() => setGrouping('individual')} />
    </fieldset>
    {grouping === 'shared' ? <SharedSchedule w={w} t={t} /> : <IndividualSchedules w={w} t={t} />}
    <Select
      label={t('admin.checklists.sessions.wizard.locationPolicy', 'Location capture')}
      onChange={(e) => setLocationPolicy(e.target.value as ChecklistGeolocationPolicy)}
      value={locationPolicy}
    >
      <option value="off">{t('admin.checklists.sessions.wizard.locationOff', 'Off')}</option>
      <option value="optional">{t('admin.checklists.sessions.wizard.locationOptional', 'Optional')}</option>
      <option value="required">{t('admin.checklists.sessions.wizard.locationRequired', 'Required')}</option>
    </Select>
  </div>;
}
