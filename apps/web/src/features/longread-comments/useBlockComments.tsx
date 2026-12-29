import { useCallback, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { Dialog } from '../../shared/ui.js';

export type BlockComment = { id: string; blockId: string; author: string; text: string; createdAt: string; resolvedAt: string | null; canDelete: boolean };
const path = (longreadId: string) => `/longreads/${longreadId}/comments`;

/** The discussion of a draft: what colleagues wrote at its blocks, what is still open, and the window to answer. */
export function useBlockComments(longreadId: string | null | undefined) {
  const { t } = useTranslation();
  const [list, setList] = useState<BlockComment[]>([]);
  const [shown, setShown] = useState<{ blockId: string | null } | null>(null);
  const [failed, setFailed] = useState(false), [busy, setBusy] = useState(false);
  const run = useCallback((request: () => Promise<BlockComment[]>) => {
    setBusy(true); setFailed(false);
    return request().then((next) => { setList(next); return true; }).catch(() => { setFailed(true); return false; }).finally(() => setBusy(false));
  }, []);
  const reload = useCallback(() => { if (longreadId) void run(() => apiRequest<BlockComment[]>(path(longreadId))); }, [longreadId, run]);
  useEffect(reload, [reload]);

  const openCount = (blockId?: string) => list.filter((item) => !item.resolvedAt && (!blockId || item.blockId === blockId)).length;
  // Others may have written since the editor was opened.
  const open = (blockId: string | null) => { setShown({ blockId }); reload(); };

  return {
    /** The entry of the editor's own menu; a lesson text without a longread has no discussion. */
    menu: <T,>(action: (label: string, run: () => void) => T) => longreadId ? action(t('longreadComments.menu', { count: openCount() }), () => open(null)) : null,
    open,
    count: (blockId?: string) => blockId ? openCount(blockId) : 0,
    badge: (blockId?: string) => blockId && openCount(blockId)
      ? <button type="button" className="ds-button ds-button--text" aria-label={t('longreadComments.openAt', { count: openCount(blockId) })} onClick={() => open(blockId)}>💬 {openCount(blockId)}</button> : null,
    dialog: (nameOf: (blockId: string) => string | undefined) => shown && longreadId ? <CommentsDialog
      comments={shown.blockId ? list.filter((item) => item.blockId === shown.blockId) : list}
      blockId={shown.blockId} nameOf={nameOf} busy={busy} failed={failed} onClose={() => setShown(null)}
      onAdd={(text) => run(() => apiRequest<BlockComment[]>(path(longreadId), { method: 'POST', body: JSON.stringify({ blockId: shown.blockId, text }) }))}
      onResolve={(id, resolved) => void run(() => apiRequest<BlockComment[]>(`${path(longreadId)}/${id}`, { method: 'PUT', body: JSON.stringify({ resolved }) }))}
      onDelete={(id) => void run(() => apiRequest<BlockComment[]>(`${path(longreadId)}/${id}`, { method: 'DELETE' }))} /> : null,
  };
}

function CommentsDialog({ comments, blockId, nameOf, busy, failed, onClose, onAdd, onResolve, onDelete }: {
  comments: BlockComment[]; blockId: string | null; nameOf: (blockId: string) => string | undefined; busy: boolean; failed: boolean; onClose: () => void;
  onAdd: (text: string) => Promise<boolean>; onResolve: (id: string, resolved: boolean) => void; onDelete: (id: string) => void;
}) {
  const { t, i18n } = useTranslation(), id = useId();
  const [text, setText] = useState('');
  const blockName = (value: string) => nameOf(value) ?? t('longreadComments.removedBlock');
  return <Dialog open onClose={onClose} labelledBy={`${id}-title`} className="admin-dialog">
    <div className="admin-dialog__header">
      <h2 id={`${id}-title`}>{t('longreadComments.title')}{blockId ? `: ${blockName(blockId)}` : ''}</h2>
      <button className="admin-dialog__close" type="button" aria-label={t('common.close', 'Close')} onClick={onClose}>✕</button>
    </div>
    <div style={{ display: 'grid', gap: 12, padding: 16, overflowWrap: 'anywhere' }}>
      {!comments.length && !busy && <p>{t(blockId ? 'longreadComments.empty' : 'longreadComments.none')}</p>}
      {comments.map((item) => <article key={item.id} className="admin-card" style={{ padding: 12, ...(item.resolvedAt && { opacity: 0.7 }) }}>
        <p><strong>{item.author}</strong> · {new Date(item.createdAt).toLocaleString(i18n.resolvedLanguage)}{item.resolvedAt ? ` · ${t('longreadComments.resolved')}` : ''}</p>
        {!blockId && <p><small>{blockName(item.blockId)}</small></p>}
        <p style={{ whiteSpace: 'pre-wrap' }}>{item.text}</p>
        <div className="admin-table-actions">
          <button type="button" className="admin-btn admin-btn--secondary" disabled={busy} onClick={() => onResolve(item.id, !item.resolvedAt)}>{t(item.resolvedAt ? 'longreadComments.reopen' : 'longreadComments.resolve')}</button>
          {item.canDelete && <button type="button" className="admin-btn admin-btn--secondary" disabled={busy} onClick={() => onDelete(item.id)}>{t('longreadComments.delete')}</button>}
        </div>
      </article>)}
      {failed && <p role="alert">{t('longreadComments.failed')}</p>}
      {blockId && <>
        <label htmlFor={`${id}-new`}>{t('longreadComments.new')}</label>
        <textarea id={`${id}-new`} rows={3} maxLength={2000} style={{ width: '100%' }} placeholder={t('longreadComments.placeholder')} value={text} onChange={(event) => setText(event.target.value)} />
        <button type="button" className="admin-btn admin-btn--primary" disabled={busy || !text.trim()} onClick={() => void onAdd(text.trim()).then((ok) => { if (ok) setText(''); })}>{t('longreadComments.add')}</button>
      </>}
    </div>
  </Dialog>;
}
