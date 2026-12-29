import { useTranslation } from 'react-i18next';

import type { ChecklistScheduleInput } from '../../shared/api/checklistSchedule.js';
import { Button, Select } from '../../shared/ui.js';

const WEEK = [1, 2, 3, 4, 5, 6, 7];
const WORKDAYS = [1, 2, 3, 4, 5];
/** 1 January 2024 was a Monday: the short names of the days come from the language itself. */
const dayName = (day: number, language: string) => new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, day)));

type Props = { value: ChecklistScheduleInput; disabled: boolean; onChange: (patch: Partial<ChecklistScheduleInput>) => void };

function Weekdays({ value, disabled, onChange }: Props) {
  const { t, i18n } = useTranslation();
  const toggle = (day: number) => onChange({ weekdays: value.weekdays.includes(day) ? value.weekdays.filter((entry) => entry !== day) : [...value.weekdays, day].sort() });
  return <div style={{ display: 'grid', gap: 8 }}>
    <div role="group" aria-label={t('checklists.schedule.days')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {WEEK.map((day) => <Button key={day} type="button" variant={value.weekdays.includes(day) ? 'primary' : 'secondary'} aria-pressed={value.weekdays.includes(day)}
        disabled={disabled} style={{ minWidth: 48, minHeight: 44 }} onClick={() => toggle(day)}>{dayName(day, i18n.language)}</Button>)}
    </div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      <Button type="button" variant="ghost" disabled={disabled} style={{ minHeight: 44 }} onClick={() => onChange({ weekdays: WEEK })}>{t('checklists.schedule.everyDay')}</Button>
      <Button type="button" variant="ghost" disabled={disabled} style={{ minHeight: 44 }} onClick={() => onChange({ weekdays: WORKDAYS })}>{t('checklists.schedule.workdays')}</Button>
    </div>
  </div>;
}

function NumberField({ label, value, max, disabled, onChange }: { label: string; value: number; max: number; disabled: boolean; onChange: (value: number) => void }) {
  return <label style={{ display: 'grid', gap: 4 }}>{label}
    <input className="ds-input" type="number" min={1} max={max} value={value} disabled={disabled} style={{ minHeight: 44, maxWidth: '10rem' }}
      onChange={(event) => onChange(Math.min(max, Math.max(1, Math.round(Number(event.target.value)) || 1)))} />
  </label>;
}

/** When it repeats and how long there is to do it. */
export function ScheduleDays({ value, disabled, onChange }: Props) {
  const { t } = useTranslation();
  return <div style={{ display: 'grid', gap: 10 }}>
    <Select label={t('checklists.schedule.frequency')} value={value.frequency} disabled={disabled}
      onChange={(event) => onChange(event.target.value === 'monthly' ? { frequency: 'monthly', monthDay: value.monthDay ?? 1 } : { frequency: 'weekly' })}>
      <option value="weekly">{t('checklists.schedule.weekly')}</option>
      <option value="monthly">{t('checklists.schedule.monthly')}</option>
    </Select>
    {value.frequency === 'weekly'
      ? <Weekdays value={value} disabled={disabled} onChange={onChange} />
      : <NumberField label={t('checklists.schedule.monthDay')} value={value.monthDay ?? 1} max={31} disabled={disabled} onChange={(monthDay) => onChange({ monthDay })} />}
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      <label style={{ display: 'grid', gap: 4 }}>{t('checklists.schedule.time', { zone: value.timezone })}
        <input className="ds-input" type="time" value={value.time} disabled={disabled} style={{ minHeight: 44, maxWidth: '10rem' }} onChange={(event) => onChange({ time: event.target.value })} />
      </label>
      <NumberField label={t('checklists.schedule.dueHours')} value={value.dueHours} max={1440} disabled={disabled} onChange={(dueHours) => onChange({ dueHours })} />
    </div>
  </div>;
}
