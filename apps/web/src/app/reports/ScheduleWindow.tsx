import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest, ApiClientError } from '../../shared/apiClient.js';
import { createSchedule, updateSchedule, type Frequency, type ReportConfig, type ReportFormat, type ReportScheduleItem, type TemplateInfo } from '../../shared/api/reportLibrary.js';
import type { PaginatedResponse } from '../../shared/api/types.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { FORMAT_LABELS, FREQUENCIES, REPORT_FORMATS } from './model.js';

type Person = { id: string; firstName: string; lastName: string | null };

/** What the window starts from: an existing timetable, or the report and settings a new one is for. */
export type ScheduleStart = { item?: ReportScheduleItem; kind?: string; config?: ReportConfig; name?: string };

type Props = { start: ScheduleStart; templates: TemplateInfo[]; kindTitle: (kind: string) => string; onClose: () => void; onDone: () => void };

/** The people who also get the notification (an existing timetable keeps this list). */
function AlsoNotify({ picked, onChange }: { picked: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useTranslation();
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => {
    apiRequest<PaginatedResponse<Person>>('/users?pageSize=100').then((result) => setPeople(result.items)).catch(() => undefined);
  }, []);
  return (
    <fieldset className="an-checks">
      <legend>{t('admin.reportsPage.alsoNotify')}</legend>
      {people.map((person) => (
        <label key={person.id}>
          <input checked={picked.includes(person.id)} onChange={() => onChange(picked.includes(person.id) ? picked.filter((id) => id !== person.id) : [...picked, person.id])} type="checkbox" />
          {[person.firstName, person.lastName].filter(Boolean).join(' ')}
        </label>
      ))}
    </fieldset>
  );
}

function initialOf({ item, kind }: ScheduleStart) {
  return {
    kind: item?.kind ?? kind ?? '',
    frequency: (item?.frequency ?? 'weekly') as Frequency,
    format: (item?.format ?? 'xlsx') as ReportFormat,
    email: item?.recipientEmail ?? '',
    recipientIds: item?.recipients.map((person) => person.id) ?? [],
  };
}

function useSchedule({ start, kindTitle, onDone }: Pick<Props, 'start' | 'kindTitle' | 'onDone'>, fallbackKind: string) {
  const { t } = useTranslation();
  const [form, setForm] = useState(() => initialOf(start));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const kind = form.kind || fallbackKind;

  async function submit() {
    const email = form.email.trim();
    if ((!start.item || email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError(t('admin.reportsPage.badEmail')); return; }
    setBusy(true);
    setError(null);
    const common = { frequency: form.frequency, format: form.format, recipientIds: form.recipientIds, ...(email ? { recipientEmail: email } : {}) };
    try {
      if (start.item) await updateSchedule(start.item.id, common);
      else await createSchedule({ ...common, name: start.name ?? kindTitle(kind), kind, config: start.config ?? { period: '30' }, enabled: true });
      onDone();
    } catch (failure) {
      setError(t(failure instanceof ApiClientError && failure.status === 400 && email ? 'admin.reportsPage.noUser' : 'admin.reportsPage.scheduleError'));
      setBusy(false);
    }
  }

  return { form: { ...form, kind }, change: (patch: Partial<typeof form>) => { setError(null); setForm((current) => ({ ...current, ...patch })); }, error, busy, submit };
}

/** «Новое расписание» (reference `dlg-rsnew`) and the change of an existing one. */
export function ScheduleWindow({ start, templates, kindTitle, onClose, onDone }: Props) {
  const { t } = useTranslation();
  const { form, change, error, busy, submit } = useSchedule({ start, kindTitle, onDone }, (templates.find((item) => item.id === 'crs') ?? templates[0])?.id ?? '');
  const fixed = Boolean(start.item ?? start.kind);
  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button disabled={busy || !form.kind} onClick={() => void submit()} type="button">{start.item ? t('admin.reportsPage.save') : t('admin.reportsPage.create')}</Button>
      </>}
      onClose={onClose}
      open
      title={start.item ? t('admin.reportsPage.scheduleEdit') : t('admin.reportsPage.scheduleNew')}
    >
      <div>
        <label className="ds-fld">
          <span>{t('admin.reportsPage.kind')}</span>
          <select className="lr-input" disabled={fixed} onChange={(event) => change({ kind: event.target.value })} value={form.kind}>
            {fixed ? <option value={form.kind}>{kindTitle(form.kind)}</option> : templates.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        <label className="ds-fld">
          <span>{t('admin.reportsPage.sendWhen')}</span>
          <select className="lr-input" onChange={(event) => change({ frequency: event.target.value as Frequency })} value={form.frequency}>
            {FREQUENCIES.map((item) => <option key={item} value={item}>{t(`admin.reportsPage.sendTime.${item}`)}</option>)}
          </select>
        </label>
        <label className="ds-fld">
          <span>{t('admin.reportsPage.toEmail')}</span>
          <input className="lr-input" maxLength={200} onChange={(event) => change({ email: event.target.value })} placeholder="manager@company.example" type="email" value={form.email} />
        </label>
        <label className="ds-fld">
          <span>{t('admin.reportsPage.format')}</span>
          <select className="lr-input" onChange={(event) => change({ format: event.target.value as ReportFormat })} value={form.format}>
            {REPORT_FORMATS.map((item) => <option key={item} value={item}>{FORMAT_LABELS[item]}</option>)}
          </select>
        </label>
        {start.item && <AlsoNotify onChange={(recipientIds) => change({ recipientIds })} picked={form.recipientIds} />}
        {error && <p className="an-error" role="alert">{error}</p>}
      </div>
    </WindowFrame>
  );
}
