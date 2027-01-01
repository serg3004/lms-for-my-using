import { FeedbackBuilder } from '../../checklist-feedback/FeedbackBuilder.js';
import { ChecklistStudioLayout } from '../../studio/ChecklistStudioLayout.js';
import { BlockGear } from '../ChecklistBlockSettings.js';
import { ContextFieldsEditor } from './ContextFieldsEditor.js';
import { GroupsEditor } from './GroupsEditor.js';
import { HeaderBlock } from './HeaderBlock.js';
import type { BuilderModel } from './useBuilderModel.js';

function FeedbackBlock({ m }: { m: BuilderModel }) {
  const { t, draft, set, block, access } = m;
  const gear = <BlockGear corner target={{ kind: 'feedback', id: null, name: t('admin.checklists.appearance.kind.feedback') }} active={block.target?.kind === 'feedback'} onOpen={block.open} t={t} />;
  return <fieldset disabled={!access.canEdit} style={{ border: 0, padding: 0, minWidth: 0 }}>
    <legend className="ui-visually-hidden">{t('admin.checklists.feedbackSectionTitle')}</legend>
    <FeedbackBuilder disabled={!access.canEdit} style={block.look('feedback', null)} gear={gear} value={draft.feedbackLayout} onChange={set.feedbackLayout} required={draft.feedbackRequired} />
  </fieldset>;
}

export function MainTab({ m }: { m: BuilderModel }) {
  const { items, itemGroups, access, itemActions, groupActions } = m;
  return <div aria-labelledby="checklist-tab-main" hidden={m.tabs.tab !== 'main'} id="checklist-panel-main" role="tabpanel">
    <ChecklistStudioLayout disabled={!access.canEdit} groups={itemGroups} items={items} onAddItem={(patch) => void itemActions.addCriterionToGroup(itemGroups.at(-1)?.id ?? null, patch)} onAddSection={() => void groupActions.addGroup()}>
      <HeaderBlock m={m} />
      <ContextFieldsEditor m={m} />
      <GroupsEditor m={m} />
      {m.draft.feedbackEnabled && <FeedbackBlock m={m} />}
    </ChecklistStudioLayout>
  </div>;
}
