import { plainText } from '@lms/shared/rich-text';
import type { ChecklistItemSummary } from '../../../shared/api/types.js';
import { Menu } from '../../../shared/ui.js';
import { BlockGear } from '../ChecklistBlockSettings.js';
import { DragHandle, SortableBox } from '../ChecklistSortable.js';
import { InlineNameField, focusNameField } from '../InlineNameField.js';
import { ItemSummary } from '../ItemSummary.js';
import { CriterionCells } from './CriterionCells.js';
import { CriterionScaleCell } from './CriterionScaleCell.js';
import type { BuilderModel } from './useBuilderModel.js';

type RowProps = { m: BuilderModel; item: ChecklistItemSummary };

function CriterionMenu({ m, item }: RowProps) {
  const { t, access, block, itemActions } = m;
  const disabled = !access.canEdit;
  return <span className="admin-criteria-row__menu" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
    <BlockGear target={{ kind: 'item', id: item.id, name: plainText(item.text) }} active={block.isOpen('item', item.id)} onOpen={block.open} t={t} />
    <Menu
      align="end"
      buttonClassName="admin-btn admin-btn--sm"
      label={<><span aria-hidden="true">⋮</span><span className="ui-visually-hidden">{t('admin.checklists.rowActions', 'Actions')}</span></>}
    >
      <button disabled={disabled} onClick={() => focusNameField(`item-text-${item.id}`)} role="menuitem" type="button">
        {t('admin.checklists.rename.action', 'Rename')}
      </button>
      <button disabled={disabled} onClick={() => itemActions.setDetailsItemId(item.id)} role="menuitem" type="button">
        {t('admin.checklists.itemDetails.action', 'Description and explanation…')}
      </button>
      <button onClick={() => void itemActions.removeItem(item)} role="menuitem" type="button">
        {t('admin.checklists.delete', 'Delete')}
      </button>
    </Menu>
  </span>;
}

/** One criterion of the table of a group. */
export function CriterionRow({ m, item, index, count }: RowProps & { index: number; count: number }) {
  const { t, access, block, rowMenu, itemActions } = m;
  const name = plainText(item.text);
  return <SortableBox className="admin-criteria-row" id={item.id} role="row" style={block.look('item', item.id, { keepPadding: true })} extra={rowMenu.triggerProps({ kind: 'item', id: item.id })}>{(itemHandle) => (<>
    <DragHandle handle={itemHandle} label={t('admin.checklists.dnd.dragCriterion', 'Drag criterion: {{name}}', { name })} />
    <div className="admin-criteria-row__order">
      <button disabled={index === 0} onClick={() => void itemActions.moveItemDirection(item.id, 'up')} type="button" aria-label={t('admin.checklists.moveNamedUp', 'Move up: {{name}}', { name })}>↑</button>
      <button disabled={index === count - 1} onClick={() => void itemActions.moveItemDirection(item.id, 'down')} type="button" aria-label={t('admin.checklists.moveNamedDown', 'Move down: {{name}}', { name })}>↓</button>
    </div>
    <InlineNameField
      id={`item-text-${item.id}`}
      className="admin-criteria-row__text"
      wrapperClassName="admin-criteria-row__name"
      multiline
      label={t('admin.checklists.field.criterion', 'Criterion')}
      value={item.text}
      maxLength={500}
      disabled={!access.canEdit}
      onCommit={(text) => itemActions.persistItem(item.id, { text })}
      t={t}
    />
    <CriterionScaleCell m={m} item={item} />
    <CriterionCells m={m} item={item} />
    <CriterionMenu m={m} item={item} />
    <ItemSummary item={item} options={m.noteOptionsFor(item)} scaled={Boolean(item.scaleId) || m.draft.scoringMode === 'scale'} disabled={!access.canEdit} onOpen={() => itemActions.setDetailsItemId(item.id)} t={t} />
  </>)}</SortableBox>;
}
