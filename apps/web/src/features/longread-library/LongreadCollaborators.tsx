import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLongreadCollaborators, inviteLongreadCollaborator } from '../../shared/api/longreads.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { Dialog } from '../../shared/ui.js';

export function LongreadCollaborators({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [recipient, setRecipient] = useState('');
  const [saving, setSaving] = useState(false);
  const [inviteStatus, setInviteStatus] = useState<'success' | 'error' | null>(null);
  const { state, reload } = useAsyncData(() => getLongreadCollaborators(id, search), [id, search], { error: t('longreadCollaboration.error'), unauthenticated: t('longread.forbidden') });

  return <Dialog open labelledBy="lr-collaboration-title" onClose={onClose} className="admin-dialog">
    <div className="admin-dialog__header">
      <h2 id="lr-collaboration-title">{t('longreadCollaboration.title')}</h2>
      <button className="admin-dialog__close" type="button" aria-label={t('longread.close')} onClick={onClose}>✕</button>
    </div>
    <div className="admin-dialog__body">
    {state.status === 'loading' && <p role="status">{t('longreadCollaboration.loading')}</p>}
    {state.status === 'error' && <p role="alert">{t('longreadCollaboration.error')}</p>}
    {state.status === 'loaded' && <>
      {state.data.canInvite && <>
        <form className="admin-dialog__row" onSubmit={(event) => {
          event.preventDefault();
          setRecipient('');
          if (search === input.trim()) reload(); else setSearch(input.trim());
        }}>
          <label htmlFor="lr-editor-search">{t('longreadCollaboration.search')}</label>
          <input id="lr-editor-search" value={input} maxLength={100} onChange={(event) => setInput(event.target.value)} />
          <button type="submit" className="admin-btn admin-btn--secondary" disabled={saving}>{t('longreadCollaboration.find')}</button>
        </form>
        <label htmlFor="lr-editor-recipient">{t('longreadCollaboration.recipient')}</label>
        <select id="lr-editor-recipient" value={recipient} disabled={saving} onChange={(event) => setRecipient(event.target.value)}>
          <option value="">{t(state.data.candidates.length ? 'longreadCollaboration.choose' : 'longreadCollaboration.emptyCandidates')}</option>
          {state.data.candidates.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select>
        <button type="button" className="admin-btn" disabled={!recipient || saving} onClick={() => {
          setSaving(true);
          setInviteStatus(null);
          void inviteLongreadCollaborator(id, recipient).then(() => {
            setRecipient('');
            setInviteStatus('success');
            reload();
          }).catch(() => setInviteStatus('error')).finally(() => setSaving(false));
        }}>{t('longreadCollaboration.invite')}</button>
      </>}
      <h3>{t('longreadCollaboration.history')}</h3>
      {state.data.history.length ? <ul>{state.data.history.map((event) => <li key={event.id}>
        {event.name || t('longreadCollaboration.unknown')} · <time dateTime={event.createdAt}>{new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(event.createdAt))}</time>
      </li>)}</ul> : <p>{t('longreadCollaboration.emptyHistory')}</p>}
    </>}
    {inviteStatus && <p role={inviteStatus === 'error' ? 'alert' : 'status'}>{t(`longreadCollaboration.${inviteStatus}`)}</p>}
    </div>
    <div className="admin-dialog__footer"><button type="button" className="admin-btn admin-btn--secondary" onClick={onClose}>{t('longread.close')}</button></div>
  </Dialog>;
}
