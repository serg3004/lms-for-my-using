import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { attachLongread, listLongreads } from '../../shared/api/longreads.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { Dialog } from '../../shared/ui.js';

/**
 * PR 551: "Add lesson → Longread from the library" in the course editor. Longreads the course already uses are not
 * offered; the chosen one becomes a lesson of the course (nothing is copied).
 */
export function AttachFromLibrary({ open, courseId, onClose, onAttached }: { open: boolean; courseId: string; onClose: () => void; onAttached: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [items, setItems] = useState<{ id: string; title: string }[] | null>(null);
  const [longreadId, setLongreadId] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'error' | 'failed' | 'used'>('idle');

  useEffect(() => {
    if (!open) return;
    let current = true;
    setLongreadId(''); setState('idle'); setItems(null);
    void listLongreads({ excludeCourseId: courseId, sort: 'title', perPage: 100 }).then((page) => { if (current) setItems(page.items); }).catch(() => { if (current) setState('failed'); });
    return () => { current = false; };
  }, [open, courseId]);

  async function attach() {
    if (!longreadId) return;
    setState('saving');
    try { await attachLongread(longreadId, { courseId }); onAttached(); }
    catch (cause) { setState(cause instanceof ApiClientError && cause.status === 409 ? 'used' : 'error'); }
  }

  return (
    <Dialog open={open} onClose={onClose} labelledBy={`${id}-title`} className="admin-dialog">
      <div className="admin-dialog__header">
        <h2 id={`${id}-title`}>{t('admin.longreadList.libraryTitle', 'Use a longread from the library')}</h2>
        <button className="admin-dialog__close" type="button" aria-label={t('common.close', 'Close')} onClick={onClose}>✕</button>
      </div>
      <div className="admin-form">
        {state === 'failed' ? <p className="admin-form__error" role="alert">{t('admin.longreadList.loadError', 'Unable to load the longreads.')}</p>
          : items && items.length === 0 ? <p className="admin-form__hint">{t('admin.longreadList.libraryNone', 'There is no longread left to use.')} <Link to="/admin/longreads">{t('admin.longreadList.title', 'Longreads')}</Link></p>
          : <>
            <label htmlFor={`${id}-longread`}>{t('admin.longreadList.libraryChoose', 'Longread')}</label>
            <select id={`${id}-longread`} value={longreadId} onChange={(event) => setLongreadId(event.target.value)}>
              <option value="">{t('admin.longreadList.libraryPlaceholder', 'Choose a longread')}</option>
              {(items ?? []).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
            <p className="admin-form__hint">{t('admin.longreadList.attachHint', 'The longread is not copied: a change shows in every course that uses it.')}</p>
          </>}
        {(state === 'error' || state === 'used') && <p className="admin-form__error" role="alert">{state === 'used' ? t('admin.longreadList.attachUsed', 'The course already uses this longread.') : t('admin.longreadList.attachError', 'Unable to use the longread in the course.')}</p>}
        <div className="admin-form__actions">
          <button className="admin-btn admin-btn--secondary" type="button" onClick={onClose}>{t('common.cancel', 'Cancel')}</button>
          <button className="admin-btn admin-btn--primary" type="button" disabled={!longreadId || state === 'saving'} onClick={() => void attach()}>{t('admin.longreadList.attach', 'Use in course')}</button>
        </div>
      </div>
    </Dialog>
  );
}
