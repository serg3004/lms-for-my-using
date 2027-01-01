import { isEmptyBlockStyle, resolveBlockStyle } from '@lms/shared/checklist-appearance';
import { checklistNumbers } from '@lms/shared/checklist-numbering';
import { checklistResultToAnswer, isChecklistAnswerComplete } from '../../features/checklist-conduct/checklistCompletion.js';
import { AppearanceBlock, itemCardStyle } from '../../shared/AppearanceBlock.js';
import { RichText } from '../../shared/RichText.js';
import { COLORS } from './colors.js';
import type { ConductView } from './conductView.js';
import { CriterionCard } from './CriterionCard.js';

/** The card of the criterion of the open step, under the name of its group. */
export function ConductCriterion({ v }: { v: ConductView }) {
  const { checklist, voice, drafts, instance, items } = v;
  const rawItem = items[v.current.itemIndex]!;
  // PR 368: the sheet-level "Skip" flag turns skipping on for every criterion.
  const item = checklist.allowSkipAll === true && !rawItem.allowSkip ? { ...rawItem, allowSkip: true } : rawItem;
  const result = instance.results.find((r) => r.itemId === item.id);
  const done = isChecklistAnswerComplete(item, checklist.scoringMode, checklistResultToAnswer(result, voice.answerItemIds.has(item.id)));
  const groupStyle = resolveBlockStyle(checklist.appearance, 'group', item.groupId);
  const groupTitle = checklist.itemGroups?.find((group) => group.id === item.groupId)?.title;
  const cardStyle = { border: `1px solid ${done ? COLORS.success : COLORS.border}`, background: done ? COLORS.successSoft : COLORS.surface, borderRadius: 14, padding: 16 };
  return <>
    {/* PR 422: the group is only named here when the author styled it, so sheets without appearance look as before. */}
    {groupTitle && !isEmptyBlockStyle(groupStyle) && (
      <AppearanceBlock appearance={checklist.appearance} kind="group" id={item.groupId} style={{ marginBottom: 8 }}><strong><RichText value={groupTitle} /></strong></AppearanceBlock>
    )}
    <div style={itemCardStyle(checklist.appearance, item.id, cardStyle, COLORS.success, done)}>
      <CriterionCard
        key={item.id}
        instanceId={instance.id}
        voiceNotes={voice.notes.filter((note) => note.place === 'answer' && note.itemId === item.id)}
        voiceSettings={voice.settings}
        onVoiceChanged={() => void voice.reload()}
        item={item}
        number={checklist.showNumbering === false ? '' : checklistNumbers(items, checklist.itemGroups ?? []).itemNumbers.get(item.id)}
        result={result}
        comment={drafts.comments[item.id] ?? result?.comment ?? ''}
        onCommentChange={(comment) => drafts.setComments((current) => ({ ...current, [item.id]: comment }))}
        scoringMode={checklist.scoringMode}
        scaleLevels={checklist.scaleLevels}
        cameraOnly={checklist.forbidGalleryPhotos === true}
        editable={v.editable}
        onSaved={v.updateInstance}
        onBusyChange={v.status.setCardBusy}
        onConflict={v.onConflict}
        t={v.t}
      />
    </div>
  </>;
}
