import { verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Badge, Button, EmptyState } from '../../../shared/ui.js';
import { BlockGear } from '../ChecklistBlockSettings.js';
import { ChecklistItemsEditor } from '../ChecklistItemsEditor.js';
import { DndContext, GroupShell, SortableContext } from '../ChecklistSortable.js';
import { groupItems } from '../domain.js';
import { CriteriaTable } from './CriteriaTable.js';
import { GroupHead } from './GroupHead.js';
import type { BuilderModel } from './useBuilderModel.js';

function GroupsTitle({ m }: { m: BuilderModel }) {
  const { t, items, itemGroups, block, access, itemActions } = m;
  return <div className="admin-builder-section-head">
    <h3>{t('admin.checklists.groupsTitle', 'Groups and criteria')} <Badge variant="neutral">{items.length}</Badge></h3>
    {itemGroups.length === 0 && <BlockGear target={{ kind: 'group', id: null, name: t('admin.checklists.appearance.kind.group') }} active={block.isOpen('group', null)} onOpen={block.open} t={t} />}
    <span className="admin-group-card__bulk">
      <Button type="button" variant="secondary" size="sm" disabled={!access.canEdit || items.length === 0 || items.every((entry) => !!entry.scaleId)} onClick={() => void itemActions.setAllScalesEnabled(true)}>{t('admin.checklists.scaleSwitch.enableAll', 'Enable scale for all criteria')}</Button>
      <Button type="button" variant="secondary" size="sm" disabled={!access.canEdit || items.every((entry) => !entry.scaleId)} onClick={() => void itemActions.setAllScalesEnabled(false)}>{t('admin.checklists.scaleSwitch.disableAll', 'Disable scale for all')}</Button>
    </span>
    <Button type="button" variant="primary" size="sm" onClick={() => void m.groupActions.addGroup()}>
      + {t('admin.checklists.addGroup', 'Group')}
    </Button>
  </div>;
}

/** The groups of the sheet with their criteria; both can be dragged. */
export function GroupsEditor({ m }: { m: BuilderModel }) {
  const { t, items, itemGroups, layoutDnd, block } = m;
  const buckets = layoutDnd.dragging ? layoutDnd.buckets : groupItems(items, itemGroups);
  return <ChecklistItemsEditor>
    <GroupsTitle m={m} />
    <DndContext {...layoutDnd.dndProps}>
      <SortableContext items={itemGroups.map((entry) => entry.id)} strategy={verticalListSortingStrategy}>
        {buckets.map(({ group, items: grouped }, index) => (
          <GroupShell key={group?.id ?? 'ungrouped'} groupId={group?.id ?? null} style={{ ...block.look('group', group?.id ?? null), position: 'relative' }}>{(handle) => (<>
            <GroupHead m={m} handle={handle} place={{ group, count: grouped.length, isFirst: index === 0, isLast: index === buckets.filter((bucket) => bucket.group).length - 1 }} />
            {grouped.length > 0 && <CriteriaTable m={m} items={grouped} />}
            {grouped.length === 0 && <EmptyState message={t('admin.checklists.noItems', 'No items yet.')} />}
          </>)}</GroupShell>
        ))}
      </SortableContext>
    </DndContext>
  </ChecklistItemsEditor>;
}
