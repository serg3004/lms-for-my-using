import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { createLongread, deleteLongreadTemplate, listLongreadTemplates, type LongreadTemplates } from '../../shared/api/longreads.js';
import { Dialog } from '../../shared/ui.js';
import { templateLanguage } from './templateLanguage.js';
import { TemplateCover } from './TemplateCover.js';

/** The template chosen on the «Templates» tab is brought into view in the list of the window. */
const show = (node: HTMLElement | null) => node?.scrollIntoView?.({ block: 'nearest' });

/**
 * PR 551: "Create a longread" outside any course. Asks only for the title and puts the new longread into the open
 * folder; the editor opens right after (the caller decides where to go).
 */
export function CreateLongreadDialog({ open, folderId, initialTemplateId = '', onClose, onCreated }: {
  open: boolean; folderId: string | null; initialTemplateId?: string; onClose: () => void; onCreated: (longread: { id: string; title: string }) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = templateLanguage(i18n.language);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [state, setState] = useState<{ status: 'idle' | 'saving' | 'error'; message?: string }>({ status: 'idle' });
  const [templates, setTemplates] = useState<LongreadTemplates | null>(null);
  const [templateId, setTemplateId] = useState('');
  useEffect(() => { if (open) { setTitle(''); setTemplateId(initialTemplateId); setState({ status: 'idle' }); } }, [open, initialTemplateId]);
  /** PR 598: templates are optional; when the list cannot be loaded the dialog still creates a blank longread. */
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    listLongreadTemplates(language, abort.signal).then((list) => setTemplates(Array.isArray(list?.builtIn) && Array.isArray(list?.organization) ? list : null)).catch(() => setTemplates(null));
    return () => abort.abort();
  }, [open, language]);

  async function removeTemplate(removed: string) {
    try { await deleteLongreadTemplate(removed); setTemplates((current) => current && { ...current, organization: current.organization.filter((item) => item.id !== removed) }); if (templateId === removed) setTemplateId(''); }
    catch { setState({ status: 'error', message: t('admin.longreadList.templateDeleteError', 'Unable to delete the template.') }); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const name = title.trim();
    if (!name) return setState({ status: 'error', message: t('admin.longreadList.titleRequired', 'Enter a title.') });
    setState({ status: 'saving' });
    try { onCreated(templateId ? await createLongread(name, folderId, { templateId, language }) : await createLongread(name, folderId)); }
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
        {templates && (templates.builtIn.length > 0 || templates.organization.length > 0) && (
          <fieldset className="lr-templates">
            <legend>{t('admin.longreadList.templateLegend', 'Start from')}</legend>
            <label className="lr-template lr-template--blank">
              <input type="radio" name={`${id}-template`} checked={templateId === ''} onChange={() => setTemplateId('')} />
              <span><strong>{t('admin.longreadList.templateBlank', 'Blank longread')}</strong><small>{t('admin.longreadList.templateBlankHint', 'One empty chapter.')}</small></span>
            </label>
            {templates.builtIn.map((item) => (
              <label className="lr-template" key={item.id} ref={item.id === initialTemplateId ? show : undefined} style={{ '--lr-template-accent': item.accent } as CSSProperties}>
                <input type="radio" name={`${id}-template`} checked={templateId === item.id} onChange={() => setTemplateId(item.id)} />
                <TemplateCover art={item.art} accent={item.accent} icon={item.icon} />
                <span><strong>{item.name}</strong><small>{t('admin.longreadList.templateChapters', { count: item.chapterCount, defaultValue: '{{count}} chapters' })} · {item.description}</small></span>
              </label>
            ))}
            {templates.organization.length > 0 && <p className="admin-form__hint">{t('admin.longreadList.templateOwn', 'Templates of your organization')}</p>}
            {templates.organization.map((item) => (
              <div className="lr-template-row" key={item.id}>
                <label className="lr-template">
                  <input type="radio" name={`${id}-template`} checked={templateId === item.id} onChange={() => setTemplateId(item.id)} />
                  <TemplateCover />
                  <span><strong>{item.name}</strong><small>{t('admin.longreadList.templateChapters', { count: item.chapterCount, defaultValue: '{{count}} chapters' })}{item.description ? ` · ${item.description}` : ''}</small>{item.preview && <small>{item.preview}</small>}</span>
                </label>
                {item.canDelete && <button className="admin-btn admin-btn--secondary" type="button" onClick={() => void removeTemplate(item.id)}>{t('admin.longreadList.templateDelete', 'Delete template')}</button>}
              </div>
            ))}
            <p className="admin-form__hint">{t('admin.longreadList.templateNote', 'A template gives structure and look only. The new longread is separate from it.')}</p>
          </fieldset>
        )}
        <p className="admin-form__hint">{t('admin.longreadList.createHint', 'It is created without a course; you can use it in courses later.')}</p>
        {state.status === 'error' && <p className="admin-form__error" role="alert">{state.message}</p>}
        <div className="admin-form__actions">
          <button className="admin-btn admin-btn--secondary" type="button" onClick={onClose}>{t('common.cancel', 'Cancel')}</button>
          <button className="admin-btn admin-btn--primary" type="submit" disabled={state.status === 'saving'}>{state.status === 'saving' ? t('common.saving', 'Saving...') : t('admin.longreadList.createAndOpen')}</button>
        </div>
      </form>
    </Dialog>
  );
}
