import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { getAccessTerm, setAccessTerm, type AccessTerm } from '../../shared/api/personData.js';
import { Button, Dialog, Input } from '../../shared/ui.js';
import { userName, type AdminUserSummary } from './model.js';

/** Plan 28.17: access given for a term, for one request: the person signs in with a second factor until the date passes. */
export function AccessTermDialog({ user, onClose, onSaved }: { user: AdminUserSummary; onClose: () => void; onSaved: (message: string) => void }) {
  const { t, i18n } = useTranslation();
  const [current, setCurrent] = useState<AccessTerm | null>(null);
  const [days, setDays] = useState('1');
  const [ticket, setTicket] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);

  useEffect(() => { void getAccessTerm(user.id).then(setCurrent).catch(() => setProblem(true)); }, [user.id]);

  async function save(term: Parameters<typeof setAccessTerm>[1], message: string) {
    setBusy(true);
    setProblem(false);
    try {
      await setAccessTerm(user.id, term);
      onSaved(message);
    } catch {
      setProblem(true);
      setBusy(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    // A day shorter than the limit by a minute, so the server's clock never finds the longest term too long.
    const until = new Date(Date.now() + Number(days) * 86_400_000 - 60_000).toISOString();
    void save({ until, ticket: ticket.trim() }, t('accessTerm.saved'));
  }

  return <Dialog describedBy="access-term-hint" labelledBy="access-term-title" onClose={onClose} open>
    <form onSubmit={submit}>
      <h2 id="access-term-title">{t('accessTerm.title', { name: userName(user) })}</h2>
      <p id="access-term-hint">{t('accessTerm.hint')}</p>
      {current?.until ? <p>{t('accessTerm.current', { until: new Date(current.until).toLocaleString(i18n.language), ticket: current.ticket })}</p> : null}
      <Input label={t('accessTerm.days')} max={30} min={1} onChange={(event) => setDays(event.target.value)} required type="number" value={days} />
      <Input label={t('accessTerm.ticket')} maxLength={120} onChange={(event) => setTicket(event.target.value)} required value={ticket} />
      {problem ? <p role="alert">{t('accessTerm.failed')}</p> : null}
      <div className="ds-dialog__actions">
        <Button onClick={onClose} type="button" variant="secondary">{t('accessTerm.close')}</Button>
        {current?.until ? <Button disabled={busy} onClick={() => void save({ until: null }, t('accessTerm.cleared'))} type="button" variant="secondary">{t('accessTerm.clear')}</Button> : null}
        <Button disabled={busy || !ticket.trim()} type="submit">{t('accessTerm.save')}</Button>
      </div>
    </form>
  </Dialog>;
}
