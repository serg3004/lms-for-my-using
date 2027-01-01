import { FormField } from '../../../shared/adminPage.js';
import type { ChecklistPreSessionVisibility } from '../../../shared/api/types.js';
import type { ChecklistInputMode } from '../../../shared/api/voicePolicy.js';
import { ChecklistCheckboxOption } from '../ChecklistHelpTip.js';
import { ChecklistSettingsForm } from '../ChecklistSettingsForm.js';
import type { BuilderModel } from './useBuilderModel.js';

type ModeFieldProps = { m: BuilderModel; id: string; label: string; hint: string; value: ChecklistInputMode; forbidden: boolean; onChange: (value: ChecklistInputMode) => void };

/** «As in the organization / on / off» for dictation and for sound recording. */
function ModeField({ m, id, label, hint, value, forbidden, onChange }: ModeFieldProps) {
  const { t } = m;
  return <FormField id={id} label={label} hint={forbidden ? t('admin.checklists.inputOffInOrg', 'Turned off for the whole organization by an administrator.') : hint}>
    <select id={id} value={value} disabled={!m.access.canEdit} onChange={(e) => onChange(e.target.value as ChecklistInputMode)}>
      <option value="inherit">{t('admin.checklists.inputMode.inherit', 'As in the organization')}</option>
      <option value="on" disabled={forbidden}>{t('admin.checklists.inputMode.on', 'On')}</option>
      <option value="off">{t('admin.checklists.inputMode.off', 'Off')}</option>
    </select>
  </FormField>;
}

function InputSettings({ m }: { m: BuilderModel }) {
  const { t, draft, set } = m;
  const policy = m.extras.inputPolicy;
  return <>
    <ModeField m={m} id="checklist-dictation-mode" label={t('admin.checklists.field.dictationMode', 'Dictation in comments')} hint={t('admin.checklists.dictationModeHint', 'The microphone button that turns speech into text. Applies to sessions already assigned too.')}
      value={draft.dictationMode} forbidden={Boolean(policy && !policy.dictationEnabled)} onChange={set.dictationMode} />
    <ModeField m={m} id="checklist-voice-mode" label={t('admin.checklists.field.voiceNotesMode', 'Sound recording in comments')} hint={t('admin.checklists.voiceModeHint', 'The reviewer can listen to the recording. Applies to sessions already assigned too.')}
      value={draft.voiceNotesMode} forbidden={Boolean(policy && !policy.voiceNotesEnabled)} onChange={set.voiceNotesMode} />
  </>;
}

/** How the sheet is filled in: numbering, skipping and photos. */
function SheetSwitches({ m }: { m: BuilderModel }) {
  const { t, draft, set } = m;
  const disabled = !m.access.canEdit;
  return <>
    <ChecklistCheckboxOption
      label={t('admin.checklists.field.showNumbering', 'Number criteria and groups')}
      hint={t('admin.checklists.showNumberingHint', 'Show numbers in preview, when filling in the sheet and in reports. The editor keeps numbers for orientation. Applies to new assignments after saving.')}
      checked={draft.showNumbering} disabled={disabled} onChange={set.showNumbering}
    />
    <ChecklistCheckboxOption
      label={t('admin.checklists.field.allowSkipAll', 'Add a “Skip” answer option')}
      hint={t('admin.checklists.allowSkipAllHint', 'The observer can skip any criterion. Skipped criteria are left out of the result. Applies to sessions assigned after you save.')}
      checked={draft.allowSkipAll} disabled={disabled} onChange={set.allowSkipAll}
    />
    <ChecklistCheckboxOption
      label={t('admin.checklists.field.forbidGalleryPhotos', 'Photos only from the camera, not from the gallery')}
      hint={t('admin.checklists.forbidGalleryPhotosHint', 'The photo button opens the camera on phones. This is a convenience for the person filling in the checklist, not protection: the system cannot check where a photo was taken from. Applies to sessions assigned after you save.')}
      checked={draft.forbidGalleryPhotos} disabled={disabled} onChange={set.forbidGalleryPhotos}
    />
  </>;
}

function FeedbackSwitches({ m }: { m: BuilderModel }) {
  const { t, draft, set } = m;
  const disabled = !m.access.canEdit;
  return <>
    <ChecklistCheckboxOption
      label={t('admin.checklists.field.feedbackEnabled', 'Add a “Feedback” section')}
      hint={t('admin.checklists.feedbackEnabledHint', 'The observer leaves strengths, development areas and a comment at the end of the session.')}
      checked={draft.feedbackEnabled}
      disabled={disabled}
      onChange={(on) => { set.feedbackEnabled(on); if (!on) set.feedbackRequired(false); }}
    />
    {draft.feedbackEnabled && !draft.feedbackLayout && (
      <ChecklistCheckboxOption
        label={t('admin.checklists.field.feedbackRequired', 'Feedback is required')}
        hint={t('admin.checklists.feedbackRequiredHint', 'A session cannot be completed until strengths and development areas are filled in. Applies to sessions assigned after you save.')}
        checked={draft.feedbackRequired}
        disabled={disabled}
        onChange={set.feedbackRequired}
      />
    )}
  </>;
}

export function LearnerSettings({ m }: { m: BuilderModel }) {
  const { t, draft, set } = m;
  return <ChecklistSettingsForm>
    <h3>{t('admin.checklists.settingsTab.learner', 'What the employee sees')}</h3>
    <FormField id="checklist-pre-session-visibility" label={t('admin.checklists.field.preSessionVisibility', 'Employee sees before the session')}>
      <select id="checklist-pre-session-visibility" value={draft.preSessionVisibility} onChange={(e) => set.preSessionVisibility(e.target.value as ChecklistPreSessionVisibility)}>
        <option value="full">{t('admin.checklists.preSessionVisibility.full', 'Structure and past feedback')}</option>
        <option value="structure_only">{t('admin.checklists.preSessionVisibility.structure_only', 'Structure only')}</option>
        <option value="none">{t('admin.checklists.preSessionVisibility.none', 'Nothing')}</option>
      </select>
    </FormField>
    <InputSettings m={m} />
    <SheetSwitches m={m} />
    <FeedbackSwitches m={m} />
  </ChecklistSettingsForm>;
}
