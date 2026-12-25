import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import {
  createEscalationRule,
  deleteEscalationRule,
  ESCALATION_CHANNELS,
  ESCALATION_EVENTS,
  ESCALATION_RECIPIENTS,
  listEscalationLog,
  listEscalationRules,
  runEscalation,
  updateEscalationRule,
  type EscalationChannel,
  type EscalationEvent,
  type EscalationLogItem,
  type EscalationRecipient,
  type EscalationRule,
} from '../shared/api/escalation.js';
import { formatDate } from '../shared/formatDate.js';
import { Button, ConfirmDialog, Dialog, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { useSaveThenRefresh } from '../shared/useSaveThenRefresh.js';

const EVENT_FALLBACK: Record<EscalationEvent, string> = { overdue: 'Assignment is overdue', missed: 'Checklist not done in time', viol: 'Critical violation in a check', cert: 'Certificate about to expire' };
const RECIPIENT_FALLBACK: Record<EscalationRecipient, string> = { head: 'Head of the department', admin: 'Administrator', user: 'The employee', deputy: 'Deputy' };
const CHANNEL_FALLBACK: Record<EscalationChannel, string> = { app: 'In the system', mail: 'By e-mail', tg: 'In Telegram' };
/** «overdue» and «cert» count days, «missed» and «viol» count minutes. */
const inDays = (event: EscalationEvent) => event === 'overdue' || event === 'cert';

function useTexts() {
  const { t } = useTranslation();
  return {
    event: (event: EscalationEvent) => t(`admin.escalation.event.${event}`, EVENT_FALLBACK[event]),
    recipient: (recipient: EscalationRecipient) => t(`admin.escalation.recipient.${recipient}`, RECIPIENT_FALLBACK[recipient]),
    channel: (channel: EscalationChannel) => t(`admin.escalation.channel.${channel}`, CHANNEL_FALLBACK[channel]),
    after: (rule: Pick<EscalationRule, 'event' | 'delay'>) => {
      if (rule.delay === 0) return t('admin.escalation.after.now', 'at once');
      if (rule.event === 'cert') return t('admin.escalation.after.certDays', '{{n}} days before the end', { n: rule.delay });
      return inDays(rule.event) ? t('admin.escalation.after.days', '{{n}} days', { n: rule.delay }) : t('admin.escalation.after.minutes', '{{n}} minutes', { n: rule.delay });
    },
  };
}

function NewRuleDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useTranslation();
  const texts = useTexts();
  const id = useId();
  const [event, setEvent] = useState<EscalationEvent>('overdue');
  const [delay, setDelay] = useState('3');
  const [recipient, setRecipient] = useState<EscalationRecipient>('head');
  const [channel, setChannel] = useState<EscalationChannel>('app');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(submitEvent: FormEvent) {
    submitEvent.preventDefault();
    if (busy) return;
    const value = Number(delay);
    if (!Number.isInteger(value) || value < 0 || value > 525_600) {
      setError(t('admin.escalation.delayError', 'Enter a whole number from 0.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createEscalationRule({ event, delay: value, recipient, channel });
      onCreated();
    } catch {
      setError(t('admin.escalation.createError', 'Unable to create the rule. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog labelledBy={`${id}-title`} onClose={onClose} open>
      <form className="rp-form" noValidate onSubmit={(formEvent) => void submit(formEvent)}>
        <h2 id={`${id}-title`}>{t('admin.escalation.newTitle', 'New escalation rule')}</h2>
        <label className="rp-field">
          <span>{t('admin.escalation.fieldEvent', 'Event')}</span>
          <select onChange={(changed) => setEvent(changed.target.value as EscalationEvent)} value={event}>
            {ESCALATION_EVENTS.map((item) => <option key={item} value={item}>{texts.event(item)}</option>)}
          </select>
        </label>
        <label className="rp-field">
          <span>{event === 'cert' ? t('admin.escalation.fieldDelayBefore', 'Days before the end') : inDays(event) ? t('admin.escalation.fieldDelayDays', 'After (days)') : t('admin.escalation.fieldDelayMinutes', 'After (minutes)')}</span>
          <input inputMode="numeric" max={525_600} min={0} onChange={(changed) => setDelay(changed.target.value)} type="number" value={delay} />
          <span className="rp-muted">{t('admin.escalation.delayHint', '0 means at once.')}</span>
        </label>
        <label className="rp-field">
          <span>{t('admin.escalation.fieldTo', 'To')}</span>
          <select onChange={(changed) => setRecipient(changed.target.value as EscalationRecipient)} value={recipient}>
            {ESCALATION_RECIPIENTS.map((item) => <option key={item} value={item}>{texts.recipient(item)}</option>)}
          </select>
        </label>
        <label className="rp-field">
          <span>{t('admin.escalation.fieldHow', 'How')}</span>
          <select onChange={(changed) => setChannel(changed.target.value as EscalationChannel)} value={channel}>
            {ESCALATION_CHANNELS.map((item) => <option key={item} value={item}>{texts.channel(item)}</option>)}
          </select>
        </label>
        {error ? <p className="rp-note rp-note--error" role="alert">{error}</p> : null}
        <div className="rp-dialog-actions">
          <Button onClick={onClose} type="button" variant="ghost">{t('common.cancel', 'Cancel')}</Button>
          <Button aria-busy={busy || undefined} disabled={busy} type="submit">{t('admin.escalation.create', 'Create')}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function logText(t: ReturnType<typeof useTranslation>['t'], item: EscalationLogItem): string {
  const { name = '', title = '', date = '', score } = item.data;
  return t(`admin.escalation.logText.${item.event}`, { defaultValue: item.event, name, title, date, score: score ?? 0 });
}

function LogCard({ items, lang }: { items: EscalationLogItem[]; lang: string }) {
  const { t } = useTranslation();
  const texts = useTexts();
  return (
    <section aria-labelledby="es-log" className="es-card">
      <h2 id="es-log">{t('admin.escalation.log', 'What was sent')}</h2>
      {items.length === 0 ? <p className="hm-muted es-empty">{t('admin.escalation.logEmpty', 'Nothing has been sent yet. Press «Check now».')}</p> : (
        <div className="es-scroll">
          <table className="rp-table es-stack">
            <thead><tr>
              <th scope="col">{t('admin.escalation.logWhen', 'When')}</th>
              <th scope="col">{t('admin.escalation.logEvent', 'Event')}</th>
              <th scope="col">{t('admin.escalation.logTo', 'To')}</th>
              <th scope="col">{t('admin.escalation.logResult', 'Result')}</th>
            </tr></thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td data-label={t('admin.escalation.logWhen', 'When')}>{formatDate(item.createdAt, lang, { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td data-label={t('admin.escalation.logEvent', 'Event')}>{logText(t, item)}</td>
                  <td data-label={t('admin.escalation.logTo', 'To')}>{item.recipientName ?? '—'} <span className="hm-muted">({texts.channel(item.channel)})</span></td>
                  <td className="es-nowrap" data-label={t('admin.escalation.logResult', 'Result')}>
                    {t(`admin.escalation.status.${item.status}`, item.status)}
                    {item.reason ? <span className="hm-muted"> · {t(`admin.escalation.reason.${item.reason}`, item.reason)}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Content() {
  const { t, i18n } = useTranslation();
  const texts = useTexts();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const messages = {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.escalation.loadError', 'Unable to load the rules. Try again later.'),
  };
  const rules = useAsyncData((signal) => listEscalationRules(signal), [], messages);
  const log = useAsyncData((signal) => listEscalationLog(signal), [], messages);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<EscalationRule | null>(null);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const saveSwitch = useSaveThenRefresh(rules.refresh);

  async function toggle(rule: EscalationRule) {
    rules.mutate((items) => items.map((item) => (item.id === rule.id ? { ...item, enabled: !rule.enabled } : item)));
    await saveSwitch(() => updateEscalationRule(rule.id, { enabled: !rule.enabled }), () => setNotice({ tone: 'error', text: t('admin.escalation.saveError', 'Unable to save the rule.') }));
  }

  async function remove() {
    if (!removing) return;
    try {
      await deleteEscalationRule(removing.id);
      setRemoving(null);
      await rules.refresh();
    } catch {
      setRemoving(null);
      setNotice({ tone: 'error', text: t('admin.escalation.deleteError', 'Unable to delete the rule.') });
    }
  }

  async function check() {
    setRunning(true);
    setNotice(null);
    try {
      const result = await runEscalation();
      const text = result.checked === 0
        ? t('admin.escalation.ranNothing', 'Nothing to send: no case matches the switched-on rules.')
        : result.sent + result.skipped + result.failed === 0
          ? t('admin.escalation.ranAlready', 'Everything found was already sent earlier.')
          : t('admin.escalation.ranDone', 'Checked: {{checked}}. Sent: {{sent}}, skipped: {{skipped}}, not delivered: {{failed}}.', result);
      setNotice({ tone: 'ok', text });
      await log.refresh();
    } catch {
      setNotice({ tone: 'error', text: t('admin.escalation.runError', 'Unable to run the check.') });
    } finally {
      setRunning(false);
    }
  }

  if (rules.state.status === 'loading') return <PageState message={t('admin.escalation.loading', 'Loading the rules...')} variant="loading" />;
  if (rules.state.status !== 'loaded') return <PageState message={rules.state.status === 'notFound' ? '' : rules.state.message} title={t('admin.escalation.title', 'Notifications and escalations')} variant="error" />;

  return (
    <div className="es-page">
      {notice ? <p className={`rp-note rp-note--${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.text}</p> : null}
      <section aria-labelledby="es-rules" className="es-card">
        <div className="es-card__head">
          <h2 id="es-rules">{t('admin.escalation.rules', 'Rules')}</h2>
          <div className="hm-actions">
            <Button aria-busy={running || undefined} disabled={running} onClick={() => { void check(); }} type="button" variant="secondary">{running ? t('admin.escalation.checking', 'Checking...') : t('admin.escalation.checkNow', 'Check now')}</Button>
            <Button onClick={() => setCreating(true)} type="button">{t('admin.escalation.newRule', 'New rule')}</Button>
          </div>
        </div>
        {rules.state.data.length === 0 ? <p className="hm-muted es-empty">{t('admin.escalation.rulesEmpty', 'There are no rules yet. Press «New rule».')}</p> : (
          <div className="es-scroll">
            <table className="rp-table es-stack">
              <thead><tr>
                <th scope="col">{t('admin.escalation.colWhen', 'When')}</th>
                <th scope="col">{t('admin.escalation.colAfter', 'After')}</th>
                <th scope="col">{t('admin.escalation.colTo', 'To')}</th>
                <th scope="col">{t('admin.escalation.colHow', 'How')}</th>
                <th scope="col">{t('admin.escalation.colOn', 'On')}</th>
                <th scope="col"><span className="rp-sr">{t('admin.escalation.colActions', 'Actions')}</span></th>
              </tr></thead>
              <tbody>
                {rules.state.data.map((rule) => (
                  <tr key={rule.id}>
                    <th data-label={t('admin.escalation.colWhen', 'When')} scope="row">{texts.event(rule.event)}</th>
                    <td data-label={t('admin.escalation.colAfter', 'After')}>{texts.after(rule)}</td>
                    <td data-label={t('admin.escalation.colTo', 'To')}>{texts.recipient(rule.recipient)}</td>
                    <td data-label={t('admin.escalation.colHow', 'How')}>{texts.channel(rule.channel)}</td>
                    <td data-label={t('admin.escalation.colOn', 'On')}>
                      <label className="nt-sw">
                        <input aria-label={t('admin.escalation.onFor', 'Rule is on: {{name}}', { name: texts.event(rule.event) })} checked={rule.enabled} className="admin-switch" onChange={() => { void toggle(rule); }} role="switch" type="checkbox" />
                      </label>
                    </td>
                    <td>
                      <button aria-label={t('admin.escalation.deleteRule', 'Delete rule: {{name}}', { name: texts.event(rule.event) })} className="es-trash" onClick={() => setRemoving(rule)} type="button">
                        <svg aria-hidden="true" fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="18"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {log.state.status === 'loaded' ? <LogCard items={log.state.data} lang={lang} /> : log.state.status === 'loading' ? <p className="hm-muted" role="status">{t('admin.escalation.loading', 'Loading the rules...')}</p> : <p role="alert">{t('admin.escalation.logError', 'Unable to load the journal.')}</p>}
      {creating ? <NewRuleDialog onClose={() => setCreating(false)} onCreated={() => { setCreating(false); void rules.refresh(); }} /> : null}
      <ConfirmDialog
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('admin.escalation.delete', 'Delete')}
        danger
        message={t('admin.escalation.deleteMessage', 'Notices by it will not be sent.')}
        onCancel={() => setRemoving(null)}
        onConfirm={() => { void remove(); }}
        open={removing !== null}
        title={t('admin.escalation.deleteTitle', 'Delete the rule?')}
      />
    </div>
  );
}

export function AdminEscalationPage(): ReactNode {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('admin.escalation.title', 'Notifications and escalations'), href: '/admin/escalation', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <AdminPageHeader
        eyebrow={t('admin.escalation.eyebrow', 'Settings')}
        subtitle={t('admin.escalation.subtitle', 'Whom and when to warn if a deadline is missed or a check found a serious violation.')}
        title={t('admin.escalation.title', 'Notifications and escalations')}
      />
      <Content />
    </AdminPageLayout>
  );
}
