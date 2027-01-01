import { RichDescriptionEditor } from '../../../shared/RichDescriptionEditor.js';
import type { ChecklistScaleLevel } from '../../../shared/api/types.js';
import { Button } from '../../../shared/ui.js';
import { DndContext, DragHandle, ItemsSortable, SortableBox } from '../ChecklistSortable.js';
import type { BuilderModel } from './useBuilderModel.js';

function LevelRow({ m, level, index }: { m: BuilderModel; level: ChecklistScaleLevel; index: number }) {
  const { t, levels, access } = m;
  const name = levels.nameOf(index);
  return <SortableBox className="admin-scale-level-row" id={String(index)}>{(levelHandle) => (<>
    <div style={{ display: 'flex', alignItems: 'center' }}>
      <DragHandle handle={levelHandle} label={t('admin.checklists.dnd.dragLevel', 'Drag level: {{name}}', { name })} />
      <div className="admin-criteria-row__order">
        <button disabled={index === 0} onClick={() => levels.move(index, index - 1)} type="button" aria-label={t('admin.checklists.moveNamedUp', 'Move up: {{name}}', { name })}>↑</button>
        <button disabled={index === levels.levels.length - 1} onClick={() => levels.move(index, index + 1)} type="button" aria-label={t('admin.checklists.moveNamedDown', 'Move down: {{name}}', { name })}>↓</button>
      </div>
    </div>
    <input style={{ gridColumn: '2 / 4' }}
      value={level.label}
      onChange={(e) => levels.update(index, { label: e.target.value })}
      placeholder={t('admin.checklists.scaleLevelLabel', 'Label')}
    />
    <input type="number" value={level.points} onChange={(e) => levels.update(index, { points: Number(e.target.value) })} />
    <button type="button" className="admin-scale-level-row__remove" onClick={() => levels.remove(index)} aria-label={t('admin.checklists.delete', 'Delete')}>×</button>
    <div style={{ gridColumn: '1 / -1', minWidth: 0 }}><RichDescriptionEditor value={level.description ?? ''} onChange={(value) => levels.update(index, { description: value })} label={t('admin.checklists.scaleLevelDescription', 'Description (optional)')} maxLength={500} disabled={!access.canEdit} compact /></div>
  </>)}</SortableBox>;
}

/** The sheet's own levels, used where a criterion has no ready-made scale. */
export function ScaleLevelsEditor({ m }: { m: BuilderModel }) {
  const { t, levels } = m;
  return <div className="admin-scale-levels">
    <label>{t('admin.checklists.scaleLevelsTitle', 'Scale levels')}</label>
    <DndContext {...levels.dnd}>
      <ItemsSortable ids={levels.levels.map((_, index) => String(index))}>
        {levels.levels.map((level, index) => <LevelRow key={index} m={m} level={level} index={index} />)}
      </ItemsSortable>
    </DndContext>
    <Button type="button" variant="secondary" size="sm" onClick={levels.add}>
      + {t('admin.checklists.addScaleLevel', 'Add level')}
    </Button>
    <p className="admin-form__hint">{t('admin.checklists.scaleLevelsHint', 'Label, description and points are freely editable — the number of levels is not limited to 5.')}</p>
    <p className="admin-form__hint">{t('admin.checklists.scaleLevelsCriterionHint', 'A criterion can also use its own ready-made scale, chosen in the criteria table; without one, the levels above apply.')}</p>
  </div>;
}
