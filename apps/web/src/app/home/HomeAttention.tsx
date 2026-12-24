import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { AdminHome } from '../../shared/api/adminHome.js';
import { sendAssignmentReminders } from '../../shared/api/assignmentActions.js';
import { LineIcon, type LineIconName } from '../../shared/lineIcons.js';
import { Button, Dialog } from '../../shared/ui.js';

type Row = { key: string; count: number; href: string; icon: LineIconName; tone: 'warn' | 'bad' | 'info' };

function rowsOf(data: AdminHome['attention']): Row[] {
  return [
    { key: 'outOfZone', count: data.outOfZone, href: '/admin/geo-map', icon: 'map', tone: 'bad' },
    { key: 'invited', count: data.invitedUsers, href: '/admin/users', icon: 'mail', tone: 'warn' },
    { key: 'overdue', count: data.overdue, href: '/admin/assignments', icon: 'clock', tone: 'bad' },
    { key: 'drafts', count: data.draftCourses, href: '/admin/courses', icon: 'book', tone: 'info' },
  ].filter((row): row is Row => row.count > 0);
}

/** The window that asks before the reminders go out. */
function RemindDialog({ open, busy, limit, onSend, onClose }: { open: boolean; busy: boolean; limit: number; onSend: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Dialog className="hm-dialog" initialFocusRef={cancel} labelledBy="hm-remind-title" onClose={onClose} open={open}>
      <h2 id="hm-remind-title">{t('admin.home.attention.confirmTitle', 'Send reminders?')}</h2>
      <p>{t('admin.home.attention.confirmText', 'Learners with overdue assignments will get a notification. Up to {{limit}} assignments are taken.', { limit })}</p>
      <div className="hm-actions">
        <Button disabled={busy} onClick={onSend} type="button">{t('admin.home.attention.send', 'Send')}</Button>
        <button className="ds-button ds-button--secondary ds-button--md" onClick={onClose} ref={cancel} type="button">{t('common.cancel', 'Cancel')}</button>
      </div>
    </Dialog>
  );
}

/** «Требует внимания»: what needs a person's hands (not logged in, overdue, drafts), each with a button that opens the list. */
export function HomeAttention({ data, onReload }: { data: AdminHome['attention']; onReload: () => void }) {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const rows = rowsOf(data);

  async function remind() {
    setBusy(true);
    try {
      const sent = await sendAssignmentReminders(data.overdueAssignmentIds);
      setResult(t('admin.home.attention.sent', 'Reminders sent: {{sent}}, not delivered: {{failed}}', { sent: sent.sent, failed: sent.failed }));
      onReload();
    } catch {
      setResult(t('admin.home.attention.sendError', 'Unable to send the reminders. Try again later.'));
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  return (
    <section aria-labelledby="hm-attention" className="hd-card">
      <div className="hd-card__head">
        <h2 className="hd-card__title" id="hm-attention">{t('admin.home.attention.title', 'Needs attention')}</h2>
        <span className="hd-spacer" />
        <span className={`hd-badge ${rows.length > 0 ? 'hd-badge--bad' : 'hd-badge--ok'}`}>{rows.length > 0 ? rows.length : t('admin.home.attention.allGood')}</span>
      </div>
      <div className="hd-attn">
        {rows.length === 0 ? <p className="hd-empty">{t('admin.home.attention.empty', 'Nothing needs attention right now.')}</p> : rows.map((row) => (
          <div className="hd-attn__row" key={row.key}>
            <span aria-hidden="true" className={`hd-tone hd-tone--${row.tone}`}><LineIcon name={row.icon} size={18} /></span>
            <div><b>{t(`admin.home.attention.${row.key}`, { count: row.count })}</b><small>{t(`admin.home.attention.${row.key}Hint`)}</small></div>
            <Link className="ds-button ds-button--secondary ds-button--sm" to={row.href}>{t('admin.home.attention.open', 'Open')}</Link>
          </div>
        ))}
        {data.overdueAssignmentIds.length > 0 && <Button onClick={() => setConfirm(true)} size="sm" type="button" variant="secondary"><LineIcon name="send" size={16} />{t('admin.home.attention.remindAll', 'Remind everyone waiting')}</Button>}
        {result && <p className="hd-note" role="status">{result}</p>}
      </div>
      <RemindDialog busy={busy} limit={data.overdueAssignmentIds.length} onClose={() => setConfirm(false)} onSend={() => { void remind(); }} open={confirm} />
    </section>
  );
}
