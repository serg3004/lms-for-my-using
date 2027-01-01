import { Button } from '../../../shared/ui.js';
import type { BuilderModel } from './useBuilderModel.js';

function UnsavedBar({ m }: { m: BuilderModel }) {
  const { t, saving } = m;
  const busy = saving.saveState.status === 'saving';
  return <div className="ui-state ui-state--warning admin-inline-banner" role="status" data-testid="checklist-unsaved-bar" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
    <span style={{ marginRight: 'auto' }}>{t('admin.checklists.unsavedBar', 'There are unsaved changes')}</span>
    <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={m.discardChanges}>{t('admin.checklists.discardChanges', 'Discard')}</Button>
    <Button type="button" variant="primary" size="sm" disabled={busy} onClick={() => void saving.saveSettings('header')}>
      {busy ? t('admin.checklists.saving', 'Saving...') : t('admin.checklists.save', 'Save')}
    </Button>
  </div>;
}

/** What stands between the header and the tabs: unsaved changes, errors and hints. */
export function BuilderNotices({ m }: { m: BuilderModel }) {
  const { t, saving, extras, items } = m;
  return <>
    {m.unsavedGuard && <UnsavedBar m={m} />}
    {saving.headerError && <p className="learner-quiz__submit-error" role="alert">{saving.headerError}</p>}
    {extras.templateState === 'saved' && <p role="status" className="admin-form__hint">{t('admin.checklists.templates.saved', 'Saved as a template of the organization.')}</p>}
    {extras.templateState === 'error' && <p role="alert" className="learner-quiz__submit-error">{t('admin.checklists.templates.saveError', 'Unable to save the template.')}</p>}
    {items.length === 0 && (
      <p id="checklist-needs-items" role="note" className="admin-form__hint">
        {t('admin.checklists.needItemsHint', 'Preview and Publish become available after you add at least one criterion.')}
      </p>
    )}
  </>;
}
