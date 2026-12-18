import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { createSchedule, updateSchedule, type Frequency, type ReportConfig, type ReportScheduleItem } from '../../shared/api/reportLibrary.js';
import type { PaginatedResponse } from '../../shared/api/types.js';
import { Button, Dialog } from '../../shared/ui.js';
import { FREQUENCIES } from './model.js';

type Person = { id: string; firstName: string; lastName: string | null };
type Props = {
  kind: string;
  config: ReportConfig;
  /** An existing timetable to edit; without it a new one is created. */
  schedule?: ReportScheduleItem;
  defaultName?: string;
  onClose: () => void;
  onDone: () => void;
};

const FREQUENCY_FALLBACK: Record<Frequency, string> = { daily: 'Every day', weekly: 'Every Monday', monthly: 'On the 1st of the month' };

/** Timetable of a report: how often, which file, who gets the notification (ready file, link to the history). */
export function ScheduleDialog({ kind, config, schedule, defaultName, onClose, onDone }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const [name, setName] = useState(schedule?.name ?? defaultName ?? '');
  const [frequency, setFrequency] = useState<Frequency>(schedule?.frequency ?? 'weekly');
  const [format, setFormat] = useState<'csv' | 'xlsx'>(schedule?.format ?? 'xlsx');
  const [recipients, setRecipients] = useState<string[]>(schedule?.recipients.map((person) => person.id) ?? []);
  const [enabled, setEnabled] = useState(schedule?.enabled ?? true);
  const [people, setPeople] = useState<Person[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<PaginatedResponse<Person>>('/users?pageSize=200', { signal: controller.signal })
      .then((result) => setPeople(result.items))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) { setError(t('admin.reportsPage.scheduleNameRequired', 'Give the schedule a name.')); return; }
    setBusy(true);
    setError(null);
    try {
      const input = { name: name.trim(), kind, config, frequency, format, recipientIds: recipients, enabled };
      if (schedule) await updateSchedule(schedule.id, input);
      else await createSchedule(input);
      onDone();
    } catch {
      setError(t('admin.reportsPage.scheduleError', 'Unable to save the schedule.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog labelledBy={`${id}-title`} onClose={onClose} open>
      <form className="rp-form" onSubmit={(event) => void submit(event)}>
        <h2 id={`${id}-title`}>{schedule ? t('admin.reportsPage.scheduleEdit', 'Edit schedule') : t('admin.reportsPage.scheduleNew', 'New schedule')}</h2>
        <p>{t('admin.reportsPage.scheduleHint', 'On schedule the report is made and the chosen people get a notification with a link to the history, where the file can be downloaded.')}</p>
        <label className="rp-field">
          <span>{t('admin.reportsPage.name', 'Name')}</span>
          <input maxLength={120} onChange={(event) => setName(event.target.value)} type="text" value={name} />
        </label>
        <div className="rp-row">
          <label className="rp-field">
            <span>{t('admin.reportsPage.frequency', 'How often')}</span>
            <select onChange={(event) => setFrequency(event.target.value as Frequency)} value={frequency}>
              {FREQUENCIES.map((item) => <option key={item} value={item}>{t(`admin.reportsPage.frequencyOption.${item}`, FREQUENCY_FALLBACK[item])}</option>)}
            </select>
          </label>
          <label className="rp-field">
            <span>{t('admin.reportsPage.format', 'File')}</span>
            <select onChange={(event) => setFormat(event.target.value as 'csv' | 'xlsx')} value={format}>
              <option value="xlsx">Excel (.xlsx)</option>
              <option value="csv">CSV</option>
            </select>
          </label>
        </div>
        <fieldset className="rp-recipients">
          <legend>{t('admin.reportsPage.recipients', 'Who gets the notification')}</legend>
          <p className="rp-muted">{t('admin.reportsPage.recipientsHint', 'You always get it too.')}</p>
          <div className="rp-recipients__list">
            {people.map((person) => (
              <label className="rp-check" key={person.id}>
                <input checked={recipients.includes(person.id)} onChange={() => setRecipients((current) => (current.includes(person.id) ? current.filter((item) => item !== person.id) : [...current, person.id]))} type="checkbox" />
                {[person.firstName, person.lastName].filter(Boolean).join(' ')}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="rp-check">
          <input checked={enabled} onChange={(event) => setEnabled(event.target.checked)} type="checkbox" />
          {t('admin.reportsPage.enabled', 'The schedule is on')}
        </label>
        {error && <p className="rp-note rp-note--error" role="alert">{error}</p>}
        <div className="rp-dialog-actions">
          <Button onClick={onClose} type="button" variant="ghost">{t('common.cancel', 'Cancel')}</Button>
          <Button aria-busy={busy || undefined} disabled={busy} type="submit">{t('admin.reportsPage.save', 'Save')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
