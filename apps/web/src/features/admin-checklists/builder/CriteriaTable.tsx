import type { ChecklistItemSummary } from '../../../shared/api/types.js';
import { ItemsSortable } from '../ChecklistSortable.js';
import { CriterionRow } from './CriterionRow.js';
import type { BuilderModel } from './useBuilderModel.js';

export function CriteriaTable({ m, items }: { m: BuilderModel; items: ChecklistItemSummary[] }) {
  const { t } = m;
  const points = m.draft.scoringMode === 'sum_points';
  return <div className={points ? 'admin-criteria-table' : 'admin-criteria-table admin-criteria-table--no-points'} role="table" aria-label={t('admin.checklists.groupsTitle', 'Groups and criteria')}>
    <div className="admin-criteria-row admin-criteria-row--head" role="row">
      <span className="admin-criteria-row__order" aria-hidden="true" />
      <span className="admin-criteria-row__order" aria-hidden="true" />
      <span>{t('admin.checklists.field.criterion', 'Criterion')}</span>
      <span>{t('admin.checklists.field.scale', 'Scale')}</span>
      {points && <span title={t('admin.checklists.scaleSwitch.pointsHint', 'Result = earned points / maximum; the checklist is passed at the pass threshold.')}>{t('admin.checklists.field.points', 'Points')}</span>}
      <span title={t('admin.checklists.scaleSwitch.weightHint', 'Weight multiplies the points of the criterion and its maximum: weight 3 makes the criterion three times as important.')}>{t('admin.checklists.field.weight', 'Weight')}</span>
      <span>{t('admin.checklists.criteriaTable.required', 'Required')}</span>
      <span>{t('admin.checklists.criteriaTable.photo', 'Photo')}</span>
      <span className="admin-criteria-row__menu" aria-hidden="true" />
    </div>
    <ItemsSortable ids={items.map((entry) => entry.id)}>
      {items.map((item, index) => <CriterionRow key={item.id} m={m} item={item} index={index} count={items.length} />)}
    </ItemsSortable>
  </div>;
}
