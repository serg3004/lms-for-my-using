import type { TFunction } from 'i18next';
import { Input } from '../../../shared/ui.js';
import { isSessionDurationValid, toSessionScheduledAt } from '../domain.js';

type ScheduleInputProps = { value: string; onChange: (value: string) => void; t: TFunction };

export function SessionTimeInput({ value, onChange, t }: ScheduleInputProps) {
  return <Input
    label={t('admin.checklists.sessions.wizard.scheduledAt', 'Date and time')}
    error={value && !toSessionScheduledAt(value) ? t('admin.checklists.sessions.wizard.invalidLocalTime', 'This time is invalid or does not exist. Choose another date or time.') : undefined}
    onChange={(event) => onChange(event.target.value)}
    required type="datetime-local" value={value}
  />;
}

export function SessionDurationInput({ value, onChange, t }: ScheduleInputProps) {
  const hint = t('admin.checklists.sessions.wizard.durationHint', 'From 1 to 1440 minutes. Leave blank if the duration is not known yet.');
  return <Input
    label={t('admin.checklists.sessions.wizard.durationMinutes', 'Duration in minutes (optional)')}
    hint={hint} error={isSessionDurationValid(value) ? undefined : hint}
    min={1} max={1440} step={1} type="number"
    onChange={(event) => onChange(event.target.value)} value={value}
  />;
}
