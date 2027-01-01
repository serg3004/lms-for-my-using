import { plainText } from '@lms/shared/rich-text';
import type { ContextField } from '../../../shared/api/types.js';
import { Menu } from '../../../shared/ui.js';
import { DragHandle, SortableBox } from '../ChecklistSortable.js';
import { InlineNameField, focusNameField } from '../InlineNameField.js';
import type { BuilderModel } from './useBuilderModel.js';

type RowProps = { m: BuilderModel; field: ContextField; index: number };

function FieldMenu({ m, field, index }: RowProps) {
  const { t, context, access } = m;
  const disabled = !access.canEdit;
  return <div className="admin-context-field-row__menu">
    <Menu
      align="end"
      buttonClassName="admin-btn admin-btn--sm"
      label={<><span aria-hidden="true">⋮</span><span className="ui-visually-hidden">{t('admin.checklists.contextFieldActions', 'Field actions: {{name}}', { name: plainText(field.label) || t('admin.checklists.contextFieldLabel', 'Field label') })}</span></>}
    >
      <button disabled={disabled} onClick={() => focusNameField(`context-field-${field.id}`)} role="menuitem" type="button">
        {t('admin.checklists.rename.action', 'Rename')}
      </button>
      <button disabled={disabled || index === 0} onClick={() => context.moveDirection(field.id, 'up')} role="menuitem" type="button">
        {t('admin.checklists.moveUp', 'Move up')}
      </button>
      <button disabled={disabled || index === context.fields.length - 1} onClick={() => context.moveDirection(field.id, 'down')} role="menuitem" type="button">
        {t('admin.checklists.moveDown', 'Move down')}
      </button>
      <button onClick={() => context.setFieldToDelete(field)} role="menuitem" type="button">
        {t('admin.checklists.delete', 'Delete')}
      </button>
    </Menu>
  </div>;
}

/** Name, type and «required» of one field of «General information». */
function FieldInputs({ m, field }: RowProps) {
  const { t, context, access } = m;
  return <>
    <label className="admin-context-field-row__field">
      <span>{t('admin.checklists.contextFieldLabel', 'Field label')}</span>
      <InlineNameField
        id={`context-field-${field.id}`}
        label={t('admin.checklists.contextFieldLabel', 'Field label')}
        value={field.label}
        maxLength={120}
        disabled={!access.canEdit}
        hintWhenEmpty
        onCommit={(label) => context.rename(field.id, label)}
        t={t}
      />
    </label>
    <label className="admin-context-field-row__field">
      <span>{t('admin.checklists.contextFieldTypeLabel', 'Field type')}</span>
      <select onChange={(e) => context.change(field.id, { type: e.target.value as ContextField['type'] })} value={field.type}>
        <option value="text">{t('admin.checklists.contextFieldType.text', 'Text')}</option>
        <option value="textarea">{t('admin.checklists.contextFieldType.textarea', 'Multiline text')}</option>
        <option value="date">{t('admin.checklists.contextFieldType.date', 'Date')}</option>
      </select>
    </label>
    <label className="admin-checklist-item__photo admin-context-field-row__required">
      <input checked={field.required} onChange={(e) => context.change(field.id, { required: e.target.checked })} type="checkbox" />
      {t('admin.checklists.contextFieldRequired', 'Required')}
    </label>
  </>;
}

export function ContextFieldRow({ m, field, index }: RowProps) {
  const { t, context, access, rowMenu } = m;
  const name = context.nameOf(index);
  return <SortableBox className="admin-context-field-row" id={field.id} extra={rowMenu.triggerProps({ kind: 'field', id: field.id })}>{(fieldHandle) => (<>
    {access.canEdit && (<>
      <DragHandle handle={fieldHandle} label={t('admin.checklists.dnd.dragField', 'Drag field: {{name}}', { name })} />
      <div className="admin-criteria-row__order">
        <button disabled={index === 0} onClick={() => context.moveDirection(field.id, 'up')} type="button" aria-label={t('admin.checklists.moveNamedUp', 'Move up: {{name}}', { name })}>↑</button>
        <button disabled={index === context.fields.length - 1} onClick={() => context.moveDirection(field.id, 'down')} type="button" aria-label={t('admin.checklists.moveNamedDown', 'Move down: {{name}}', { name })}>↓</button>
      </div>
    </>)}
    <FieldInputs m={m} field={field} index={index} />
    <FieldMenu m={m} field={field} index={index} />
  </>)}</SortableBox>;
}
