import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { checkLongreadPublish, type LongreadPublishCheck } from '../../shared/api/longreads.js';
import { Dialog } from '../../shared/ui.js';
import { PublishWarnings } from './PublishWarnings.js';
import { ScheduleSection } from './ScheduleSection.js';

/** PR 639: asks the server what publishing would do, shows blocking reasons and accessibility remarks, and publishes only on the author's word. */
export function PublishDialog({ open, target, longreadId, busy, onCancel, onConfirm }: { open: boolean; target: string; longreadId?: string | null; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const { t } = useTranslation(), titleId = useId(), cancel = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error' } | { status: 'ready'; check: LongreadPublishCheck }>({ status: 'loading' });
  useEffect(() => {
    if (!open) return;
    let current = true;
    setState({ status: 'loading' });
    checkLongreadPublish(target).then((check) => { if (current) setState({ status: 'ready', check }); }).catch(() => { if (current) setState({ status: 'error' }); });
    return () => { current = false; };
  }, [open, target]);
  const check = state.status === 'ready' ? state.check : null;
  return <Dialog open={open} onClose={onCancel} labelledBy={titleId} style={{ width: 'min(640px, calc(100vw - 32px))' }} initialFocusRef={cancel}>
    {open && <>
      <h2 id={titleId}>{t('longreadPanel.publishTitle')}</h2>
      <p>{t('longreadPanel.publishIntro')}</p>
      <p>{t('longreadPanel.exercisesNote')}</p>
      <div role="status">
        {state.status === 'loading' && <p>{t('longreadPanel.checking')}</p>}
        {state.status === 'error' && <p role="alert">{t('longreadPanel.checkFailed')}</p>}
        {check && check.reasons.length > 0 && <div role="alert"><p>{t('longreadPanel.blocking')}</p><ul>{check.reasons.map((reason, index) => <li key={`${reason.code}-${index}`}>
          {t(`longreadPanel.reasons.${reason.code}`, { defaultValue: t('longreadPanel.reasons.other', { message: reason.message ?? reason.code }) })}</li>)}</ul></div>}
        {check && (check.warnings.length ? <><h3>{t('longreadAccessibility.publicationWarnings')}</h3><PublishWarnings warnings={check.warnings} beforePublish /></> : <p>{t('longreadPanel.noWarnings')}</p>)}
        {check?.incompleteLanguages?.length ? <ul>{check.incompleteLanguages.map(({ language, missing }) => <li key={language}>
          {t('longreadTranslations.incomplete', { language: t(`longreadTranslations.languages.${language}`), count: missing })}</li>)}</ul> : null}
      </div>
      {longreadId && <ScheduleSection longreadId={longreadId} />}
      <div className="ds-dialog__actions">
        <button className="admin-btn admin-btn--secondary" type="button" ref={cancel} onClick={onCancel}>{t('longread.cancel')}</button>
        <button className="admin-btn admin-btn--primary" type="button" disabled={busy || !check || !check.ok} onClick={onConfirm}>{t('longreadPanel.confirm')}</button>
      </div>
    </>}
  </Dialog>;
}
