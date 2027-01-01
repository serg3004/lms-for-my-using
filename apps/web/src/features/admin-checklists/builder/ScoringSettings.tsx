import { FormField } from '../../../shared/adminPage.js';
import { ChecklistCheckboxOption, ChecklistHelpTip } from '../ChecklistHelpTip.js';
import { ChecklistSettingsForm } from '../ChecklistSettingsForm.js';
import { SCORING_MODES } from '../domain.js';
import { ScaleLevelsEditor } from './ScaleLevelsEditor.js';
import type { BuilderModel } from './useBuilderModel.js';

/** Points shown to the employee and the pass threshold; a sheet without points has neither. */
function PointsSettings({ m }: { m: BuilderModel }) {
  const { t, draft, set, access } = m;
  if (draft.scoringMode === 'none') {
    return <p className="admin-form__hint">{t('admin.checklists.scoring.noneHint', 'Without points: the check is only completed. No percentage, pass threshold or “passed / not passed” is shown.')}</p>;
  }
  return <>
    <ChecklistCheckboxOption
      label={t('admin.checklists.field.showPointsToLearner', 'Show points to the employee')}
      hint={t('admin.checklists.showPointsToLearnerHint', 'After completion show points alongside the percentage. New assignments only. Staff reports keep their points.')}
      checked={draft.showPointsToLearner} disabled={!access.canEdit} onChange={set.showPointsToLearner}
    />
    <FormField id="checklist-threshold" label={t('admin.checklists.field.passThreshold', 'Pass threshold, %')}>
      <input id="checklist-threshold" type="number" min={0} max={100} value={draft.passThreshold} onChange={(e) => set.passThreshold(Number(e.target.value))} />
    </FormField>
  </>;
}

export function ScoringSettings({ m }: { m: BuilderModel }) {
  const { t, draft, set, checklist, scoringModeLabels } = m;
  const mode = draft.scoringMode;
  return <ChecklistSettingsForm>
    <h3 className="admin-heading-tip">
      {t('admin.checklists.scoringTitle', 'Scoring')}
      <ChecklistHelpTip name={scoringModeLabels[mode]}>{t(`admin.checklists.scoringModeInfo.${mode}`, mode)}</ChecklistHelpTip>
    </h3>
    <div className="admin-seg">
      {SCORING_MODES.map((entry) => (
        <button key={entry} type="button" className={entry === mode ? 'admin-seg__btn admin-seg__btn--active' : 'admin-seg__btn'} onClick={() => set.scoringMode(entry)}>
          {scoringModeLabels[entry]}
        </button>
      ))}
    </div>
    {mode === 'scale' && <ScaleLevelsEditor m={m} />}
    <PointsSettings m={m} />
    {mode !== checklist.scoringMode && (checklist.status !== 'draft') && (
      <p className="admin-form__hint" role="note">{t('admin.checklists.scoring.changeNote', 'The new mode will not affect checks that are already assigned: they keep the mode they were assigned with.')}</p>
    )}
  </ChecklistSettingsForm>;
}
