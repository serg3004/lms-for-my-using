import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { createLongread } from '../../shared/api/longreads.js';
import { Dialog } from '../../shared/ui.js';

/**
 * PR 551: "Create a longread" outside any course. Asks only for the title and puts the new longread into the open
 * folder; the editor opens right after (the caller decides where to go).
 */
export function CreateLongreadDialog({ open, folderId, onClose, onCreated }: {
  open: boolean; folderId: string | null; onClose: () => void; onCreated: (longread: { id: string; title: string }) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [state, setState] = useState<{ status: 'idle' | 'saving' | 'error'; message?: string }>({ status: 'idle' });
  useEffect(() => { if (open) { setTitle(''); setState({ status: 'idle' }); } }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const name = title.trim();
    if (!name) return setState({ status: 'error', message: t('admin.longreadList.titleRequired', 'Enter a title.') });
    setState({ status: 'saving' });
    try { onCreated(await createLongread(name, folderId)); }
    catch { setState({ status: 'error', message: t('admin.longreadList.createError', 'Unable to create the longread.') }); }
  }

  return (
    <Dialog open={open} onClose={onClose} labelledBy={`${id}-title`} className="admin-dialog" initialFocusRef={input}>
      <div className="admin-dialog__header">
        <h2 id={`${id}-title`}>{t('admin.longreadList.createTitle', 'New longread')}</h2>
        <button className="admin-dialog__close" type="button" aria-label={t('common.close', 'Close')} onClick={onClose}>✕</button>
      </div>
      <form className="admin-form" onSubmit={(event) => void submit(event)}>
        <label htmlFor={`${id}-name`}>{t('admin.longreadList.titleLabel', 'Title')}</label>
        <input id={`${id}-name`} ref={input} maxLength={200} value={title} aria-invalid={state.status === 'error'} onChange={(event) => setTitle(event.target.value)} />
        <p className="admin-form__hint">{t('admin.longreadList.createHint', 'It is created without a course; you can use it in courses later.')}</p>
        {state.status === 'error' && <p className="admin-form__error" role="alert">{state.message}</p>}
        <div className="admin-form__actions">
          <button className="admin-btn admin-btn--secondary" type="button" onClick={onClose}>{t('common.cancel', 'Cancel')}</button>
          <button className="admin-btn admin-btn--primary" type="submit" disabled={state.status === 'saving'}>{state.status === 'saving' ? t('common.saving', 'Saving...') : t('admin.longreadList.create', 'Create')}</button>
        </div>
      </form>
    </Dialog>
  );
}
