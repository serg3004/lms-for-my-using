import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../shared/ConfirmDialog.js';
import { Button } from '../../../shared/ui.js';
import { TestUsage } from './TestUsage.js';
import type { TestEditorModel } from './useTestEditor.js';

/** «There are unsaved changes» with «discard» and «save». */
function UnsavedBar({ m }: { m: TestEditorModel }) {
  const { t } = useTranslation();
  const working = m.busy || m.copying;
  const reload = () => { m.bypassGuard(); window.location.reload(); };
  return <div className="assessment-editor-footer ui-state ui-state--warning admin-inline-banner">
    <span role="status">{m.label('unsaved')}{m.savedAt && <small> · {t('admin.assessmentBuilder.editor.savedAt', { time: new Date(m.savedAt).toLocaleTimeString() })}</small>}</span>
    <span className="assessment-editor-footer__actions">
      {m.initial && <Button type="button" variant="secondary" disabled={working} onClick={reload}>{m.label('discardChanges')}</Button>}
      {m.initial && <Button type="button" disabled={working} onClick={() => void m.requestSave('save')}>{t('admin.assessmentBuilder.update')}</Button>}
    </span>
  </div>;
}

/** The question before changing a published test. */
function ConfirmPublished({ m }: { m: TestEditorModel }) {
  const { t } = useTranslation();
  const { pending } = m;
  return <ConfirmDialog open={pending !== null} title={m.label('confirmTitle')}
    message={pending && <div><p>{m.label(pending.document.hasAttempts ? 'confirmWithAttempts' : 'confirmText')}</p><TestUsage document={pending.document} /></div>}
    confirmLabel={m.label('confirm')} cancelLabel={t('admin.assessmentBuilder.cancel')}
    onCancel={() => m.setPending(null)} onConfirm={() => {
      if (!pending) return;
      m.setPending(null);
      void m.save(pending.action, pending.content, true);
    }} />;
}

export function TestEditorFooter({ m }: { m: TestEditorModel }) {
  return <>
    {m.feedback.length > 0 && <ul role="alert" className="admin-form__error">{m.feedback.map((message, index) => <li key={index}>{message}</li>)}</ul>}
    {m.conflict && <p>
      <Button type="button" variant="secondary" style={{ minHeight: 44 }} onClick={() => { m.bypassGuard(); window.location.reload(); }}>{m.label('loadChanges')}</Button>
    </p>}
    {m.dirty && <UnsavedBar m={m} />}
    <ConfirmPublished m={m} />
  </>;
}
