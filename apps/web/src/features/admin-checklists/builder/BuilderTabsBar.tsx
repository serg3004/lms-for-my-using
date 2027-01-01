import { Button } from '../../../shared/ui.js';
import { ChecklistBuilderTabs } from '../ChecklistBuilderTabs.js';
import type { BuilderModel } from './useBuilderModel.js';

/** The tabs with «Save» next to them and the error of the last save under them. */
export function BuilderTabsBar({ m }: { m: BuilderModel }) {
  const { t, saving, tabs } = m;
  const { saveState, errorTab } = saving;
  return <>
    <ChecklistBuilderTabs active={tabs.tab} errorTab={errorTab} onChange={tabs.changeTab} t={t}>
      <p role="status" className="admin-form__hint">
        {saving.hasUnsavedChanges
          ? t('admin.checklists.unsavedChanges', 'There are unsaved changes.')
          : t('admin.checklists.allSaved', 'All changes are saved.')}
      </p>
      <Button type="button" variant="primary" disabled={saveState.status === 'saving' || !m.access.canEdit} onClick={() => void saving.saveSettings()}>
        {saveState.status === 'saving' ? t('admin.checklists.saving', 'Saving...') : t('admin.checklists.save', 'Save')}
      </Button>
    </ChecklistBuilderTabs>
    {saveState.status === 'error' && <p className="learner-quiz__submit-error" role="alert">{saveState.message}{errorTab && errorTab !== tabs.tab && (<> <button type="button" className="admin-back-link" onClick={saving.goToErrorField}>{t('admin.checklists.tab.goToError', 'Go to the field')}</button></>)}</p>}
  </>;
}
