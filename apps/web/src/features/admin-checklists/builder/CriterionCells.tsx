import type { ChecklistItemSummary } from '../../../shared/api/types.js';
import type { BuilderModel } from './useBuilderModel.js';

type CellProps = { m: BuilderModel; item: ChecklistItemSummary };

/** Points exist only where the result is a sum; with a scale they come from its levels. */
function PointsCell({ m, item }: CellProps) {
  const { t, itemActions } = m;
  if (m.draft.scoringMode !== 'sum_points') return null;
  if (item.scaleId) {
    return <div className="admin-criteria-cell admin-criteria-cell--points-from-scale" title={t('admin.checklists.scaleSwitch.pointsFromScale', 'Points come from the levels of the scale')}>
      <span aria-hidden="true">{t('admin.checklists.field.points', 'Points')}</span>
      <span>{t('admin.checklists.scaleSwitch.fromScale', 'from scale')}</span>
    </div>;
  }
  return <div className="admin-criteria-cell">
    <span aria-hidden="true">{t('admin.checklists.field.points', 'Points')}</span>
    <input
      type="number"
      className="admin-criteria-row__points"
      value={item.points}
      onChange={(e) => itemActions.updateItemLocally(item.id, { points: Number(e.target.value) })}
      onBlur={(e) => void itemActions.persistItem(item.id, { points: Number(e.target.value) })}
      aria-label={t('admin.checklists.field.points', 'Points')}
    />
  </div>;
}

/** Points, weight, «required» and «photo» of one criterion. */
export function CriterionCells({ m, item }: CellProps) {
  const { t, itemActions } = m;
  return <>
    <PointsCell m={m} item={item} />
    <div className="admin-criteria-cell">
      <span aria-hidden="true">{t('admin.checklists.field.weight', 'Weight')}</span>
      <input
        type="number"
        className="admin-criteria-row__weight"
        min={1}
        value={item.weight ?? 1}
        onChange={(e) => itemActions.updateItemLocally(item.id, { weight: Number(e.target.value) })}
        onBlur={(e) => void itemActions.persistItem(item.id, { weight: Number(e.target.value) })}
        aria-label={t('admin.checklists.field.weight', 'Weight')}
        title={t('admin.checklists.scaleSwitch.weightHint', 'Weight multiplies the points of the criterion and its maximum: weight 3 makes the criterion three times as important.')}
      />
    </div>
    <label className="admin-criteria-cell">
      <span aria-hidden="true">{t('admin.checklists.criteriaTable.required', 'Required')}</span>
      <input
        className="admin-switch"
        type="checkbox"
        checked={item.isRequired}
        onChange={(e) => itemActions.changeItem(item.id, { isRequired: e.target.checked })}
        aria-label={t('admin.checklists.field.isRequired', 'Required item')}
      />
    </label>
    <label className="admin-criteria-cell">
      <span aria-hidden="true">{t('admin.checklists.criteriaTable.photo', 'Photo')}</span>
      <input
        className="admin-switch"
        type="checkbox"
        checked={item.photoRequired}
        onChange={(e) => itemActions.changeItem(item.id, { photoRequired: e.target.checked })}
        aria-label={t('admin.checklists.field.photoRequired', 'Photo required')}
      />
    </label>
  </>;
}
