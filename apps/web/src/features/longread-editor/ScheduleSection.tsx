import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';

type Plan = { publishAt: string | null; reasons?: unknown[] };
const path = (longreadId: string) => `/longreads/${longreadId}/publish-schedule`;

/** «Publish later» inside the publish window: choose a time, see what is planned, take it back. */
export function ScheduleSection({ longreadId }: { longreadId: string }) {
  const { t, i18n } = useTranslation(), id = useId();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [when, setWhen] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  useEffect(() => {
    let current = true;
    void apiRequest<Plan>(path(longreadId)).then((next) => { if (current) setPlan(next); }, () => { if (current) setProblem(t('longreadSchedule.failed')); });
    return () => { current = false; };
  }, [longreadId, t]);

  function send(init: RequestInit) {
    setBusy(true); setProblem('');
    void apiRequest<Plan>(path(longreadId), init).then(setPlan, () => setProblem(t('longreadSchedule.failed'))).finally(() => setBusy(false));
  }
  function schedule() {
    const time = new Date(when);
    if (!(time.getTime() > Date.now())) { setProblem(t('longreadSchedule.past')); return; }
    send({ method: 'PUT', body: JSON.stringify({ publishAt: time.toISOString() }) });
  }

  return <div role="group" aria-labelledby={`${id}-title`} style={{ display: 'grid', gap: 8, justifyItems: 'start', borderTop: '1px solid var(--color-border)', marginBlock: 12, paddingTop: 12 }}>
    <strong id={`${id}-title`}>{t('longreadSchedule.title')}</strong>
    {plan?.publishAt ? <>
      <p>{t('longreadSchedule.planned', { date: new Date(plan.publishAt).toLocaleString(i18n.resolvedLanguage) })}</p>
      {Boolean(plan.reasons?.length) && <p role="alert">{t('longreadSchedule.blocked')}</p>}
      <button type="button" className="admin-btn admin-btn--secondary" disabled={busy} onClick={() => send({ method: 'DELETE' })}>{t('longreadSchedule.cancel')}</button>
    </> : <>
      <label htmlFor={`${id}-when`}>{t('longreadSchedule.when')}</label>
      <input id={`${id}-when`} type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} />
      <button type="button" className="admin-btn admin-btn--secondary" disabled={busy || !when || !plan} onClick={schedule}>{t('longreadSchedule.plan')}</button>
    </>}
    {problem && <p role="alert">{problem}</p>}
  </div>;
}
