import { plainText } from '@lms/shared/rich-text';
import type { ChecklistItemSummary } from '../../../shared/api/types.js';
import { describeScaleLevels } from '../domain.js';
import type { BuilderModel } from './useBuilderModel.js';

/** Pseudo-option of the criterion scale dropdown that opens the scale editor instead of picking a scale. */
const CREATE_SCALE_OPTION = '__create_scale__';

/** The scale switch of a criterion and the choice of its scale. */
export function CriterionScaleCell({ m, item }: { m: BuilderModel; item: ChecklistItemSummary }) {
  const { t, access, scales, itemActions } = m;
  const name = plainText(item.text);
  function choose(value: string) {
    if (value === CREATE_SCALE_OPTION) {
      itemActions.setScaleCreateForItemId(item.id);
      return;
    }
    void itemActions.persistItem(item.id, { scaleId: value });
  }
  return <div className="admin-criteria-cell admin-criteria-cell--scale">
    <label className="admin-criteria-scale-switch">
      <input
        className="admin-switch"
        type="checkbox"
        role="switch"
        checked={!!item.scaleId}
        disabled={!access.canEdit}
        onChange={(e) => void itemActions.setItemScaleEnabled(item, e.target.checked)}
        aria-label={t('admin.checklists.scaleSwitch.label', 'Scale: {{name}}', { name })}
      />
      <span aria-hidden="true">{t('admin.checklists.field.scale', 'Scale')}</span>
    </label>
    {item.scaleId && (
      <select
        className="admin-criteria-row__scale"
        value={item.scaleId}
        disabled={!access.canEdit}
        onChange={(e) => choose(e.target.value)}
        title={describeScaleLevels(scales.find((s) => s.id === item.scaleId)?.levels ?? [])}
        aria-label={t('admin.checklists.scaleSwitch.choose', 'Scale of the criterion: {{name}}', { name })}
      >
        <option value={CREATE_SCALE_OPTION}>+ {t('admin.checklists.scaleManager.createOption', 'Create scale')}</option>
        {scales.filter((s) => s.status === 'active' || s.id === item.scaleId).map((s) => (
          <option key={s.id} value={s.id}>{s.name}</option>
        ))}
      </select>
    )}
  </div>;
}
