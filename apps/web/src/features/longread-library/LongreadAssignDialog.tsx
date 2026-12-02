import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { LongreadAccessSettings } from './LongreadAccessSettings.js';
import { downloadQrSvg, qrSvg } from '../admin-checklists/publicQr.js';
import { assignLongread, listLongreadAssigned, setLongreadLink, type LongreadAssigned, type LongreadAssignmentTarget } from '../../shared/api/longreads.js';
import { listDepartments } from '../../shared/api/departments.js';
import { listUsers } from '../../shared/api/users.js';
import { apiRequest } from '../../shared/apiClient.js';
import { Dialog } from '../../shared/ui.js';

type Option = { id: string; name: string };

async function loadOptions(target: LongreadAssignmentTarget): Promise<Option[]> {
  if (target === 'group') return apiRequest<Option[]>('/groups');
  if (target === 'department') return (await listDepartments({ status: 'active', pageSize: 100 })).items;
  const result = await listUsers({ pageSize: 100 });
  return result.items.map((user) => ({ id: user.id, name: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email }));
}

/**
 * PR 552: give a longread to a person, a group or a department with a due date, see who has it and how far they are, and
 * share a link or QR code. `manager` is the manager workspace: a person or a group of the team, no link (the API checks the team).
 */
export function LongreadAssignDialog({ longread, onClose, manager = false, canManageAccess = false }: { longread: { id: string; title: string } | null; onClose: () => void; manager?: boolean; canManageAccess?: boolean }) {
  const { t } = useTranslation();
  const id = useId();
  const targets = manager ? (['user', 'group'] as const) : (['user', 'group', 'department'] as const);
  const [target, setTarget] = useState<LongreadAssignmentTarget>('user');
  const [targetId, setTargetId] = useState('');
  const [options, setOptions] = useState<Option[]>([]);
  const [dueAt, setDueAt] = useState('');
  const [link, setLink] = useState('');
  const [assigned, setAssigned] = useState<LongreadAssigned | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [accessOpen, setAccessOpen] = useState(false);
  const longreadId = longread?.id;

  const reload = useCallback(async () => {
    if (!longreadId) return;
    try { setAssigned(await listLongreadAssigned(longreadId)); } catch { setFeedback({ text: t('admin.longreadAssign.error'), error: true }); }
  }, [longreadId, t]);
  useEffect(() => {
    setTarget('user'); setTargetId(''); setDueAt(''); setLink(''); setAssigned(null); setFeedback(null); setAccessOpen(false);
    void reload();
  }, [longreadId, reload]);
  useEffect(() => {
    if (!longreadId) return;
    let active = true;
    void loadOptions(target).then((rows) => { if (active) setOptions(rows); }).catch(() => { if (active) setFeedback({ text: t('admin.longreadAssign.error'), error: true }); });
    return () => { active = false; };
  }, [longreadId, target, t]);

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!longread) return;
    setBusy(true);
    try {
      const result = await assignLongread(longread.id, { target, targetId, dueAt: new Date(dueAt).toISOString() });
      setFeedback({ text: t('admin.longreadAssign.assigned', { count: result.assigned }), error: false });
      await reload();
    } catch { setFeedback({ text: t('admin.longreadAssign.error'), error: true }); } finally { setBusy(false); }
  }

  async function updateLink(enable: boolean) {
    if (!longread) return;
    setBusy(true);
    try {
      const { token } = await setLongreadLink(longread.id, enable);
      setLink(token ? new URL(`/learn/longreads/${encodeURIComponent(longread.id)}?token=${encodeURIComponent(token)}`, window.location.origin).href : '');
      setFeedback({ text: t(enable ? 'admin.longreadAssign.linkReady' : 'admin.longreadAssign.linkRevoked'), error: false });
      await reload();
    } catch { setFeedback({ text: t('admin.longreadAssign.error'), error: true }); } finally { setBusy(false); }
  }

  return (
    <Dialog open={longread !== null} onClose={onClose} labelledBy={`${id}-title`} className="admin-dialog">
      <div className="admin-dialog__header">
        <h2 id={`${id}-title`}>{t('admin.longreadAssign.title', { title: longread?.title ?? '' })}</h2>
        <button className="admin-dialog__close" type="button" aria-label={t('common.close', 'Close')} onClick={onClose}>✕</button>
      </div>
      <form className="admin-form" onSubmit={(event) => void assign(event)}>
        <label htmlFor={`${id}-target`}>{t('admin.longreadAssign.target')}</label>
        <select id={`${id}-target`} value={target} onChange={(event) => { setTarget(event.target.value as LongreadAssignmentTarget); setTargetId(''); setOptions([]); }}>
          {targets.map((type) => <option key={type} value={type}>{t(`admin.longreadAssign.${type}`)}</option>)}
        </select>
        <label htmlFor={`${id}-recipient`}>{t('admin.longreadAssign.recipient')}</label>
        <select id={`${id}-recipient`} required value={targetId} onChange={(event) => setTargetId(event.target.value)}>
          <option value="">{t('admin.longreadAssign.choose')}</option>
          {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <label htmlFor={`${id}-due`}>{t('admin.longreadAssign.due')}</label>
        <input id={`${id}-due`} required type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} />
        <div className="admin-form__actions">
          <button className="admin-btn admin-btn--primary" type="submit" disabled={busy || !targetId || !dueAt}>{t('admin.longreadAssign.assign')}</button>
        </div>
      </form>
      {assigned && <section aria-labelledby={`${id}-who`}>
        <h3 id={`${id}-who`}>{t('admin.longreadAssign.who')}</h3>
        {assigned.items.length === 0 ? <p className="admin-form__hint">{t('admin.longreadAssign.nobody')}</p>
          : <ul>{assigned.items.map((row) => <li key={row.userId}>{row.name} · {t('admin.longreadAssign.dueLabel', { date: new Date(row.dueAt).toLocaleString() })} · {t(`admin.longreadAssign.status.${row.status}`)}</li>)}</ul>}
      </section>}
      {!manager && <section aria-labelledby={`${id}-link`}>
        <h3 id={`${id}-link`}>{t('admin.longreadAssign.linkTitle')}</h3>
        <p className="admin-form__hint">{t('admin.longreadAssign.linkHint')}{assigned?.linkEnabled && !link ? ` ${t('admin.longreadAssign.linkActive')}` : ''}</p>
        <div className="td-actions" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="admin-btn" disabled={busy} onClick={() => void updateLink(true)}>{t('admin.longreadAssign.rotate')}</button>
          <button type="button" className="admin-btn" disabled={busy || !assigned?.linkEnabled} onClick={() => void updateLink(false)}>{t('admin.longreadAssign.revoke')}</button>
        </div>
        {link && <>
          <label htmlFor={`${id}-url`}>{t('admin.longreadAssign.link')}</label>
          <input id={`${id}-url`} readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
          <img width={144} height={144} alt={t('admin.longreadAssign.qr')} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(link))}`} />
          <button type="button" className="admin-btn" onClick={() => downloadQrSvg(link, longread?.title ?? 'longread')}>{t('admin.longreadAssign.qr')}</button>
        </>}
      </section>}
      {longreadId && (manager || canManageAccess) && <details open={accessOpen} onToggle={(event) => setAccessOpen(event.currentTarget.open)}>
        <summary>{t('longreadAccess.title')}</summary>
        {accessOpen && <LongreadAccessSettings key={longreadId} longreadId={longreadId} />}
      </details>}
      {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'admin-form__error' : undefined}>{feedback.text}</p>}
    </Dialog>
  );
}
