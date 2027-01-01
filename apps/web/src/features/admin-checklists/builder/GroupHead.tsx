import { plainText } from '@lms/shared/rich-text';
import type { ChecklistItemGroup } from '../../../shared/api/types.js';
import { BlockGear, GEAR_GUTTER } from '../ChecklistBlockSettings.js';
import { DragHandle, type GroupShell } from '../ChecklistSortable.js';
import { InlineNameField, focusNameField } from '../InlineNameField.js';
import type { BuilderModel } from './useBuilderModel.js';

type Handle = Parameters<Parameters<typeof GroupShell>[0]['children']>[0];
export type GroupPlace = { group: ChecklistItemGroup | null; count: number; isFirst: boolean; isLast: boolean };

/** Moving, renaming, copying and deleting a named group. */
function GroupButtons({ m, group, isFirst, isLast }: { m: BuilderModel; group: ChecklistItemGroup; isFirst: boolean; isLast: boolean }) {
  const { t, block, groupActions, access } = m;
  const name = plainText(group.title);
  return <>
    <BlockGear corner target={{ kind: 'group', id: group.id, name }} active={block.isOpen('group', group.id)} onOpen={block.open} t={t} />
    <button className="admin-btn admin-btn--sm" disabled={isFirst} onClick={() => void groupActions.moveGroupDirection(group.id, 'up')} type="button" aria-label={t('admin.checklists.moveNamedUp', 'Move up: {{name}}', { name })}>↑</button>
    <button className="admin-btn admin-btn--sm" disabled={isLast} onClick={() => void groupActions.moveGroupDirection(group.id, 'down')} type="button" aria-label={t('admin.checklists.moveNamedDown', 'Move down: {{name}}', { name })}>↓</button>
    <button className="admin-btn admin-btn--sm" disabled={!access.canEdit} onClick={() => focusNameField(`group-title-${group.id}`)} type="button" aria-label={t('admin.checklists.rename.namedGroup', 'Rename group: {{name}}', { name })}>{t('admin.checklists.rename.action', 'Rename')}</button>
    <button className="admin-btn admin-btn--sm" onClick={() => void groupActions.copyGroup(group.id)} type="button">{t('admin.checklists.copyGroup', 'Copy')}</button>
    <button className="admin-btn admin-btn--sm" onClick={() => groupActions.askDeleteGroup(group)} type="button" aria-label={t('admin.checklists.deleteNamedGroup', 'Delete group: {{name}}', { name })}>{t('admin.checklists.delete', 'Delete')}</button>
  </>;
}

/** The name of a group; criteria without one stand under «Ungrouped» once groups exist. */
function GroupTitle({ m, group }: { m: BuilderModel; group: ChecklistItemGroup | null }) {
  const { t, itemGroups, groupActions, access } = m;
  if (!group) return itemGroups.length > 0 ? <h4>{t('admin.checklists.ungroupedItems', 'Ungrouped')}</h4> : null;
  const taken = (name: string) => itemGroups.some((other) => other.id !== group.id && plainText(other.title).trim().toLowerCase() === plainText(name).toLowerCase());
  return <InlineNameField
    id={`group-title-${group.id}`}
    label={t('admin.checklists.groupTitle', 'Group title')}
    value={group.title}
    maxLength={120}
    disabled={!access.canEdit}
    validate={(name) => (taken(name) ? t('admin.checklists.rename.duplicateGroup', 'A group with this name already exists') : null)}
    onCommit={(name) => groupActions.persistGroupTitle(group.id, name)}
    t={t}
  />;
}

export function GroupHead({ m, place, handle }: { m: BuilderModel; place: GroupPlace; handle: Handle }) {
  const { t, block, rowMenu, itemActions, itemGroups } = m;
  const { group, count, isFirst, isLast } = place;
  const ungroupedName = itemGroups.length > 0 ? t('admin.checklists.ungroupedItems', 'Ungrouped') : t('admin.checklists.appearance.kind.group');
  return <div className="admin-group-card__head" style={{ paddingInlineEnd: GEAR_GUTTER }} {...(group ? rowMenu.triggerProps({ kind: 'group', id: group.id }) : {})}>
    {!group && <BlockGear corner target={{ kind: 'group', id: null, name: ungroupedName }} active={block.isOpen('group', null)} onOpen={block.open} t={t} />}
    {group && handle && <DragHandle handle={handle} label={t('admin.checklists.dnd.dragGroup', 'Drag group: {{name}}', { name: plainText(group.title) })} />}
    <div className="admin-group-card__title">
      <GroupTitle m={m} group={group} />
      <p className="admin-group-card__count">{t('admin.checklists.groupCriterionCount', '{{count}} criteria', { count })}</p>
    </div>
    <div className="admin-group-card__actions">
      {group && <GroupButtons m={m} group={group} isFirst={isFirst} isLast={isLast} />}
      <button className="admin-btn admin-btn--sm admin-btn--primary" onClick={() => void itemActions.addCriterionToGroup(group?.id ?? null)} type="button">
        + {t('admin.checklists.addCriterion', 'Criterion')}
      </button>
    </div>
  </div>;
}
