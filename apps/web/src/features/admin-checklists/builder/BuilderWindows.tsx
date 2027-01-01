import { plainText } from '@lms/shared/rich-text';
import { BlockSettingsWindow } from '../ChecklistBlockSettings.js';
import { ChecklistPreviewDialog } from '../ChecklistPreviewDialog.js';
import { ItemDetailsDialog } from '../ItemDetailsDialog.js';
import { ScaleManagerDialog } from '../ScaleManagerDialog.js';
import type { BuilderModel } from './useBuilderModel.js';

function Preview({ m }: { m: BuilderModel }) {
  const { checklist, draft, t } = m;
  const items = m.items.map((item) => ({ ...item, scale: m.scales.find((scale) => scale.id === item.scaleId) ?? item.scale }));
  return <ChecklistPreviewDialog
    title={draft.title || checklist.title}
    description={draft.description}
    checklistId={checklist.id}
    photos={m.extras.sheetPhotos}
    items={items}
    groups={m.itemGroups}
    contextFields={m.context.fields}
    scoringMode={draft.scoringMode}
    scaleLevels={draft.scaleLevels}
    passThreshold={draft.passThreshold}
    feedbackLayout={draft.feedbackLayout}
    appearance={draft.appearance}
    feedbackEnabled={draft.feedbackEnabled}
    feedbackRequired={draft.feedbackRequired}
    allowSkipAll={draft.allowSkipAll}
    showNumbering={draft.showNumbering}
    showSheetPhotos={draft.showSheetPhotos}
    showPointsToLearner={draft.showPointsToLearner}
    cameraOnly={draft.forbidGalleryPhotos}
    onClose={() => m.extras.setPreviewOpen(false)}
    t={t}
  />;
}

/** The organization's scales: opened from the menu, and from a criterion that asks for a new one. */
function ScaleWindows({ m }: { m: BuilderModel }) {
  const { t, extras, itemActions } = m;
  const creatingFor = itemActions.scaleCreateForItemId;
  return <>
    <ScaleManagerDialog onChanged={() => void m.reloadScales()} onClose={() => extras.setScaleManagerOpen(false)} open={extras.scaleManagerOpen} t={t} />
    <ScaleManagerDialog
      onChanged={() => void m.reloadScales()}
      onClose={() => itemActions.setScaleCreateForItemId(null)}
      onSaved={(scale) => {
        itemActions.setScaleCreateForItemId(null);
        if (creatingFor) void itemActions.persistItem(creatingFor, { scaleId: scale.id });
      }}
      open={creatingFor !== null}
      startCreating
      t={t}
    />
  </>;
}

function Details({ m }: { m: BuilderModel }) {
  const { t, items, itemActions } = m;
  const target = items.find((entry) => entry.id === itemActions.detailsItemId);
  if (!target) return null;
  return <ItemDetailsDialog
    key={target.id}
    item={target}
    onClose={() => itemActions.setDetailsItemId(null)}
    onSave={async (patch) => { await itemActions.persistItem(target.id, patch); }}
    applyCount={target.scaleId ? items.filter((entry) => entry.id !== target.id && entry.scaleId === target.scaleId).length : 0}
    onApplyAll={(patch) => itemActions.applyNoteRuleToAll(target, patch)}
    open
    options={m.noteOptionsFor(target)}
    t={t}
  />;
}

/** The window follows renames and closes when its block is gone (deleted group or criterion). */
function BlockWindow({ m }: { m: BuilderModel }) {
  const { t, block, items, itemGroups, draft } = m;
  const { target } = block;
  if (!target) return null;
  const liveName = () => {
    if (target.kind === 'group') return target.id === null ? target.name : itemGroups.find((entry) => entry.id === target.id)?.title;
    if (target.kind === 'item') return items.find((entry) => entry.id === target.id)?.text;
    return t(`admin.checklists.appearance.kind.${target.kind}`);
  };
  const live = liveName();
  if (live === undefined) return null;
  const kindIds = target.kind === 'item' ? items.map((entry) => entry.id) : target.kind === 'group' ? itemGroups.map((entry) => entry.id) : [];
  return <BlockSettingsWindow target={{ ...target, name: plainText(live) }} appearance={draft.appearance} onChange={m.set.appearance} onClose={block.close} disabled={!m.access.canEdit} t={t}
    kindIds={kindIds} scope={block.scope} onScopeChange={block.setScope} />;
}

export function BuilderWindows({ m }: { m: BuilderModel }) {
  return <>
    {m.extras.previewOpen && <Preview m={m} />}
    <ScaleWindows m={m} />
    <Details m={m} />
    <BlockWindow m={m} />
  </>;
}
