import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getChecklistSchedule, saveChecklistSchedule, type ChecklistSchedule, type ChecklistScheduleInput } from '../../shared/api/checklistSchedule.js';
import { apiErrorText } from '../../shared/apiValidationMessage.js';

const blank = (): ChecklistScheduleInput => ({
  active: true, frequency: 'weekly', weekdays: [1, 2, 3, 4, 5], monthDay: null, time: '09:00',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, dueHours: 24, targets: [],
});

const toForm = (schedule: ChecklistSchedule): ChecklistScheduleInput => ({
  active: schedule.active, frequency: schedule.frequency, weekdays: schedule.weekdays, monthDay: schedule.monthDay, time: schedule.time,
  timezone: schedule.timezone, dueHours: schedule.dueHours, targets: schedule.targets,
});

/** The saved repeat of a sheet, the form over it and the saving, which acts at once (not part of the settings' save). */
export function useSchedule(checklistId: string) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<ChecklistSchedule | null>(null);
  const [form, setForm] = useState<ChecklistScheduleInput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.resolve(getChecklistSchedule(checklistId)).then((response) => {
      if (!live || !response?.schedule) return;
      setSaved(response.schedule);
      setForm(toForm(response.schedule));
    }).catch((caught: unknown) => { if (live) setError(apiErrorText(caught, t('checklists.schedule.loadError'))); });
    return () => { live = false; };
  }, [checklistId, t]);

  const save = useCallback(async (input: ChecklistScheduleInput) => {
    setBusy(true);
    setError(null);
    try {
      const response = await saveChecklistSchedule(checklistId, input);
      setSaved(response.schedule);
      setForm(toForm(response.schedule));
      setDone(true);
    } catch (caught) {
      setError(apiErrorText(caught, t('checklists.schedule.saveError')));
    } finally {
      setBusy(false);
    }
  }, [checklistId, t]);

  const change = (patch: Partial<ChecklistScheduleInput>) => { setDone(false); setForm((current) => ({ ...(current ?? blank()), ...patch })); };
  /** Switching off stops it at once; switching on only opens the form, saving starts it. */
  function toggle(on: boolean) {
    if (on) { change({ active: true }); return; }
    if (saved?.active) void save({ ...toForm(saved), active: false });
    else setForm((current) => (current ? { ...current, active: false } : current));
  }

  return { saved, form, error, busy, done, change, toggle, save };
}
