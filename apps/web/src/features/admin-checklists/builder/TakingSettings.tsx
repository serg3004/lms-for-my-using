import { FormField } from '../../../shared/adminPage.js';
import type { ChecklistAccessMode } from '../../../shared/api/types.js';
import { ChecklistCheckboxOption } from '../ChecklistHelpTip.js';
import { ChecklistPublicAccessCard } from '../ChecklistPublicAccessCard.js';
import { ChecklistSettingsForm } from '../ChecklistSettingsForm.js';
import type { BuilderModel } from './useBuilderModel.js';

function AccessMode({ m }: { m: BuilderModel }) {
  const { t, draft, set, access } = m;
  const mode = draft.accessMode;
  return <FormField id="checklist-access-mode" label={t('admin.checklists.field.accessMode', 'How the checklist is taken')} hint={t(`admin.checklists.accessModeHint.${mode}`, mode)}>
    {access.canSwitchAccessMode ? (
      <select id="checklist-access-mode" value={mode} onChange={(e) => set.accessMode(e.target.value as ChecklistAccessMode)}>
        <option value="assigned">{t('admin.checklists.accessMode.assigned', 'By assignment')}</option>
        <option value="free">{t('admin.checklists.accessMode.free', 'Free access')}</option>
      </select>
    ) : (
      <>
        <output id="checklist-access-mode">{t(`admin.checklists.accessMode.${mode}`, mode)}</output>
        <small className="admin-form__hint">{t('admin.checklists.accessMode.adminOnly', 'Only an administrator can change this.')}</small>
      </>
    )}
  </FormField>;
}

/** The pin to the dashboard and the entry by link, both only for a free checklist. */
function FreeAccess({ m }: { m: BuilderModel }) {
  const { t, draft, set, checklist } = m;
  const published = checklist.status === 'published';
  return <>
    <ChecklistCheckboxOption
      label={t('admin.checklists.field.pinned', 'Pin to the dashboard')}
      hint={published
        ? t('admin.checklists.pinnedHint', 'Shows the checklist as a tile at the top of the learner pages. Up to 8 checklists can be pinned.')
        : t('admin.checklists.pinnedDraftHint', 'Available once the checklist is published.')}
      checked={draft.pinned}
      disabled={!published}
      onChange={set.pinned}
    />
    {/* PR 466: the entry by link / QR follows the saved sheet; an unsaved switch to free access shows the "save first" note. */}
    <ChecklistPublicAccessCard
      checklistId={checklist.id}
      isAdmin={m.access.canSwitchAccessMode}
      savedAccessMode={checklist.accessMode ?? 'assigned'}
      status={checklist.status}
      title={checklist.title}
    />
  </>;
}

function AdvancedSettings({ m }: { m: BuilderModel }) {
  const { t, draft, set, access } = m;
  return <details>
    <summary>{t('admin.checklists.advancedTitle', 'Additional settings')}</summary>
    <ChecklistCheckboxOption
      label={t('admin.checklists.field.requiresReview', 'Require an instructor to confirm the result before it counts')}
      hint={t('admin.checklists.requiresReviewHint', 'When enabled, learner submissions are computed automatically but stay pending until an instructor or manager approves each item.')}
      checked={draft.requiresReview}
      onChange={set.requiresReview}
    />
    {access.canManageEditAccess && (
      <ChecklistCheckboxOption
        label={t('admin.checklists.field.allowEditByAll', 'Allow everyone to edit this checklist')}
        hint={t('admin.checklists.allowEditByAllHint', 'When off, only you and administrators can edit this checklist. Other employees can still view it and assign it.')}
        checked={draft.allowEditByAll}
        onChange={set.allowEditByAll}
      />
    )}
    <ChecklistCheckboxOption
      label={t('admin.checklists.field.allowFinishIncomplete', 'Allow finishing a session with unanswered criteria')}
      hint={t('admin.checklists.allowFinishIncompleteHint', 'The observer can complete the session without answering every criterion. Unanswered criteria are recorded as skipped and are not counted in the result. Applies to sessions assigned after you save.')}
      checked={draft.allowFinishIncomplete}
      onChange={set.allowFinishIncomplete}
    />
  </details>;
}

export function TakingSettings({ m }: { m: BuilderModel }) {
  return <ChecklistSettingsForm>
    <h3>{m.t('admin.checklists.settingsTab.taking', 'Taking the checklist')}</h3>
    <AccessMode m={m} />
    {m.draft.accessMode === 'free' && <FreeAccess m={m} />}
    <AdvancedSettings m={m} />
  </ChecklistSettingsForm>;
}
