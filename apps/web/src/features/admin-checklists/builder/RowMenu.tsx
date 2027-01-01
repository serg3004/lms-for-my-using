import type { ReactNode } from 'react';
import { plainText } from '@lms/shared/rich-text';
import { ContextMenu } from '../../../shared/ContextMenu.js';
import { focusNameField } from '../InlineNameField.js';
import type { BuilderModel } from './useBuilderModel.js';

type Content = { label: string; items: ReactNode };
const NOTHING: Content = { label: '', items: null };

function RenameEntry({ m, id }: { m: BuilderModel; id: string }) {
  return <button disabled={!m.access.canEdit} onClick={() => focusNameField(id)} role="menuitem" type="button">{m.t('admin.checklists.rename.action', 'Rename')}</button>;
}

function Entry({ m, onClick, disabled = false, children }: { m: BuilderModel; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return <button disabled={!m.access.canEdit || disabled} onClick={onClick} role="menuitem" type="button">{children}</button>;
}

const labelOf = (m: BuilderModel, name: string) => m.t('admin.checklists.contextMenu.rowLabel', 'Actions: {{name}}', { name });

function groupContent(m: BuilderModel, id: string): Content {
  const group = m.itemGroups.find((entry) => entry.id === id);
  if (!group) return NOTHING;
  return {
    label: labelOf(m, plainText(group.title)),
    items: <>
      <RenameEntry m={m} id={`group-title-${group.id}`} />
      <Entry m={m} onClick={() => void m.groupActions.copyGroup(group.id)}>{m.t('admin.checklists.copyGroup', 'Copy')}</Entry>
      <Entry m={m} onClick={() => m.groupActions.askDeleteGroup(group)}>{m.t('admin.checklists.delete', 'Delete')}</Entry>
    </>,
  };
}

function itemContent(m: BuilderModel, id: string): Content {
  const item = m.items.find((entry) => entry.id === id);
  if (!item) return NOTHING;
  return {
    label: labelOf(m, plainText(item.text)),
    items: <>
      <RenameEntry m={m} id={`item-text-${item.id}`} />
      <Entry m={m} onClick={() => m.itemActions.setDetailsItemId(item.id)}>{m.t('admin.checklists.itemDetails.action', 'Description and explanation…')}</Entry>
      <Entry m={m} onClick={() => void m.itemActions.removeItem(item)}>{m.t('admin.checklists.delete', 'Delete')}</Entry>
    </>,
  };
}

function fieldContent(m: BuilderModel, id: string): Content {
  const { fields } = m.context;
  const field = fields.find((entry) => entry.id === id);
  if (!field) return NOTHING;
  return {
    label: labelOf(m, plainText(field.label) || m.t('admin.checklists.contextFieldLabel', 'Field label')),
    items: <>
      <RenameEntry m={m} id={`context-field-${field.id}`} />
      <Entry m={m} disabled={fields[0]?.id === field.id} onClick={() => m.context.moveDirection(field.id, 'up')}>{m.t('admin.checklists.moveUp', 'Move up')}</Entry>
      <Entry m={m} disabled={fields.at(-1)?.id === field.id} onClick={() => m.context.moveDirection(field.id, 'down')}>{m.t('admin.checklists.moveDown', 'Move down')}</Entry>
      <Entry m={m} onClick={() => m.context.setFieldToDelete(field)}>{m.t('admin.checklists.delete', 'Delete')}</Entry>
    </>,
  };
}

const CONTENT = { group: groupContent, item: itemContent, field: fieldContent };

/** PR 413: the menu of a group, a criterion or a field of «General information» (right button, menu key, long press). */
export function RowMenu({ m }: { m: BuilderModel }) {
  const target = m.rowMenu.state?.target;
  const content = target ? CONTENT[target.kind](m, target.id) : NOTHING;
  return <ContextMenu label={content.label} onClose={m.rowMenu.close} state={m.rowMenu.state}>{content.items}</ContextMenu>;
}
