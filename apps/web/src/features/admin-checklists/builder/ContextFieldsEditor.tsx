import { Badge, Button } from '../../../shared/ui.js';
import { BlockGear, GEAR_GUTTER } from '../ChecklistBlockSettings.js';
import { ChecklistItemsEditor } from '../ChecklistItemsEditor.js';
import { DndContext, ItemsSortable } from '../ChecklistSortable.js';
import { ContextFieldRow } from './ContextFieldRow.js';
import type { BuilderModel } from './useBuilderModel.js';

/** «General information»: what the observer fills in before the criteria. */
export function ContextFieldsEditor({ m }: { m: BuilderModel }) {
  const { t, block, context } = m;
  const { fields } = context;
  return <ChecklistItemsEditor style={{ ...block.look('info', null), position: 'relative' }}>
    <div className="admin-builder-section-head" style={{ paddingInlineEnd: GEAR_GUTTER }}>
      <h3>{t('admin.checklists.contextFieldsTitle', 'General information')} <Badge variant="neutral">{fields.length}</Badge></h3>
      <BlockGear corner target={{ kind: 'info', id: null, name: t('admin.checklists.appearance.kind.info') }} active={block.target?.kind === 'info'} onOpen={block.open} t={t} />
    </div>
    <p className="admin-form__hint">{t('admin.checklists.contextFieldsHint', 'Filled in by the observer before the criteria.')}</p>
    <div className="admin-context-fields">
      <DndContext {...context.dnd}>
        <ItemsSortable ids={fields.map((field) => field.id)}>
          {fields.map((field, index) => <ContextFieldRow key={field.id} m={m} field={field} index={index} />)}
        </ItemsSortable>
      </DndContext>
    </div>
    <Button onClick={context.add} type="button" variant="secondary" size="sm">
      + {t('admin.checklists.addContextField', 'Field')}
    </Button>
  </ChecklistItemsEditor>;
}
