import type { TFunction } from 'i18next';
import { FormField } from '../../../shared/adminPage.js';
import type { ChecklistGeolocationPolicy } from '../../../shared/api/types.js';
import { ChecklistCheckboxOption } from '../ChecklistHelpTip.js';
import { ChecklistModuleSettingsBlock } from '../ChecklistModuleSettings.js';
import { ChecklistSettingsForm } from '../ChecklistSettingsForm.js';
import type { BuilderModel } from './useBuilderModel.js';

function locationHint(policy: ChecklistGeolocationPolicy | '', t: TFunction) {
  if (policy === '') return t('admin.checklists.recordLocationOrgDefault', 'Not set: the organization default applies when a session is scheduled.');
  if (policy === 'off') return t('admin.checklists.recordLocationOffHint', 'Location is not recorded for this checklist.');
  return t('admin.checklists.defaultLocationCapturePolicyHint', 'Pre-fills the location capture policy when scheduling a session for this checklist.');
}

function LocationPolicy({ m }: { m: BuilderModel }) {
  const { t, draft, set, access } = m;
  const policy = draft.defaultLocationCapturePolicy;
  const recorded = policy === 'optional' || policy === 'required';
  return <>
    <ChecklistCheckboxOption
      label={t('admin.checklists.field.recordLocation', 'Record location at the start and end of the observation')}
      hint={locationHint(policy, t)}
      checked={recorded}
      disabled={!access.canEdit}
      onChange={(on) => set.defaultLocationCapturePolicy(on ? 'optional' : 'off')}
    />
    {recorded && (
      <FormField id="checklist-default-location-policy" label={t('admin.checklists.field.defaultLocationCapturePolicy', 'Location requirement')}>
        <select id="checklist-default-location-policy" value={policy} disabled={!access.canEdit} onChange={(e) => set.defaultLocationCapturePolicy(e.target.value as ChecklistGeolocationPolicy)}>
          <option value="optional">{t('admin.checklists.sessions.wizard.locationOptional', 'Optional')}</option>
          <option value="required">{t('admin.checklists.sessions.wizard.locationRequired', 'Required')}</option>
        </select>
      </FormField>
    )}
  </>;
}

export function LocationSettings({ m }: { m: BuilderModel }) {
  const { t, draft, set, access } = m;
  return <ChecklistSettingsForm>
    <h3>{t('admin.checklists.settingsTab.locationModule', 'Location and module')}</h3>
    <LocationPolicy m={m} />
    <ChecklistModuleSettingsBlock
      canEditObservers={access.canSwitchAccessMode}
      withoutPoints={draft.scoringMode === 'none'}
      disabled={!access.canEdit}
      locationPolicy={draft.defaultLocationCapturePolicy}
      onChange={set.moduleSettings}
      onResetLocation={() => set.defaultLocationCapturePolicy('')}
      t={t}
      value={draft.moduleSettings}
    />
  </ChecklistSettingsForm>;
}
