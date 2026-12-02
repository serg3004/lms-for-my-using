import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { saveLongreadTemplate } from '../../shared/api/longreads.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { Dialog } from '../../shared/ui.js';
import { templateLanguage } from './templateLanguage.js';

/** PR 598: "Save as template" from the editor. Says plainly what a template does not hold. */
export function SaveTemplateDialog({ longreadId, defaultName, onClose }: { longreadId: string; defaultName: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(defaultName);
  const [description, setDescription] = useState('');
  const [state, setState] = useState<{ status: 'idle' | 'saving' | 'saved' | 'error'; message?: string }>({ status: 'idle' });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setState({ status: 'error', message: t('longreadTemplates.nameRequired', 'Enter a name.') });
    setState({ status: 'saving' });
    try {
      await saveLongreadTemplate(longreadId, { name: trimmed, ...(description.trim() ? { description: description.trim() } : {}), language: templateLanguage(i18n.language) });
      setState({ status: 'saved' });
    } catch (error) {
      const limit = error instanceof ApiClientError && error.status === 409;
      setState({ status: 'error', message: limit ? t('longreadTemplates.limit', 'The organization has too many templates. Delete one first.') : t('longreadTemplates.error', 'Unable to save the template.') });
    }
  }

  return (
    <Dialog open onClose={onClose} labelledBy={`${id}-title`} className="admin-dialog" initialFocusRef={input}>
      <div className="admin-dialog__header">
        <h2 id={`${id}-title`}>{t('longreadTemplates.saveTitle', 'Save as template')}</h2>
        <button className="admin-dialog__close" type="button" aria-label={t('common.close', 'Close')} onClick={onClose}>✕</button>
      </div>
      {state.status === 'saved' ? (
        <div className="admin-form">
          <p role="status">{t('longreadTemplates.saved', 'The template is saved. Choose it when creating a new longread.')}</p>
          <div className="admin-form__actions"><button className="admin-btn admin-btn--primary" type="button" onClick={onClose}>{t('common.close', 'Close')}</button></div>
        </div>
      ) : (
        <form className="admin-form" onSubmit={(event) => void submit(event)}>
          <label htmlFor={`${id}-name`}>{t('longreadTemplates.name', 'Template name')}</label>
          <input id={`${id}-name`} ref={input} maxLength={120} value={name} aria-invalid={state.status === 'error'} onChange={(event) => setName(event.target.value)} />
          <label htmlFor={`${id}-description`}>{t('longreadTemplates.description', 'Description (optional)')}</label>
          <textarea id={`${id}-description`} maxLength={500} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} />
          <p className="admin-form__hint">{t('longreadTemplates.includes', 'The template keeps chapters, block order, settings and look.')}</p>
          <p className="admin-form__hint">{t('longreadTemplates.excludes', 'Files, tests, results and other language versions are not included: such blocks become a note to fill in. Nothing is copied from the organization files.')}</p>
          {state.status === 'error' && <p className="admin-form__error" role="alert">{state.message}</p>}
          <div className="admin-form__actions">
            <button className="admin-btn admin-btn--secondary" type="button" onClick={onClose}>{t('common.cancel', 'Cancel')}</button>
            <button className="admin-btn admin-btn--primary" type="submit" disabled={state.status === 'saving'}>{state.status === 'saving' ? t('common.saving', 'Saving...') : t('longreadTemplates.save', 'Save template')}</button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
