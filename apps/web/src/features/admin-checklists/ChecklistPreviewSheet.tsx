import type { RefObject } from 'react';
import { checklistLabel } from '@lms/shared/checklist-numbering';

import { AppearanceBlock } from '../../shared/AppearanceBlock.js';
import { ChecklistPhotoStrip } from '../../shared/ChecklistPhotoStrip.js';
import { RichDescription } from '../../shared/RichDescription.js';
import { RichText } from '../../shared/RichText.js';
import { ContextFields, FeedbackFields } from '../checklist-conduct/ChecklistConductFields.js';
import { checklistItemLevels } from '../checklist-conduct/checklistCompletion.js';
import { PreviewCriterion } from './ChecklistPreviewCriterion.js';
import { groupItems } from './domain.js';
import type { PreviewProps } from './ChecklistPreviewDialog.js';
import type { usePreviewSheet } from './usePreviewSheet.js';

/** PR 447: the gap between sheet blocks is a wrapper's own, so it exists whether or not the author styled the block. */
const BLOCK_GAP = { marginBottom: 12 } as const;

type Sheet = ReturnType<typeof usePreviewSheet>;
type PartProps = { props: PreviewProps; titleId: string };

export function PreviewHeader({ props, titleId, hintId, closeButton }: PartProps & { hintId: string; closeButton: RefObject<HTMLButtonElement | null> }) {
  const { title, description, onClose, t } = props;
  return (
    <AppearanceBlock appearance={props.appearance} kind="header" style={{ marginBottom: 8 }}>
    <header className="admin-preview-panel__header" style={{ marginBottom: 4 }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <p className="admin-form__hint">{t('admin.checklists.previewTitle', 'Preview')}</p>
        {/* PR 445: the pictures of the sheet come first, above its title (the close button stays at the top). */}
        {props.showSheetPhotos !== false && props.checklistId && props.photos && <ChecklistPhotoStrip checklistId={props.checklistId} photos={props.photos} title={title} />}
        <h2 id={titleId} style={{ margin: 0 }}><RichText value={title} /></h2>
      </div>
      <button ref={closeButton} className="admin-dialog__close" style={{ flex: 'none', minWidth: 44, minHeight: 44 }} type="button" onClick={onClose} aria-label={t('admin.checklists.close', 'Close')}>×</button>
    </header>
    <p id={hintId} className="admin-form__hint">{t('admin.checklists.previewHint', 'This is a local simulation — nothing here is saved or sent to anyone.')}</p>
    {description && <p><RichDescription value={description} /></p>}
    </AppearanceBlock>
  );
}

function PreviewContext({ props, titleId, sheet }: PartProps & { sheet: Sheet }) {
  const { contextFields, t } = props;
  const { values, setValues } = sheet;
  if (contextFields.length === 0) return null;
  return (
    <div style={BLOCK_GAP}><AppearanceBlock appearance={props.appearance} kind="info"><section id={`${titleId}-info`} aria-label={t('admin.checklists.contextFieldsTitle', 'General information')}>
          <h3>{t('admin.checklists.contextFieldsTitle', 'General information')}</h3>
          <ContextFields fields={[...contextFields].sort((a, b) => a.order - b.order)} values={values} disabled={false}
            onChange={(id, value) => setValues((previous) => ({ ...previous, [id]: value }))} t={t} />
        </section></AppearanceBlock></div>
  );
}

function PreviewGroups({ props, titleId, sheet }: PartProps & { sheet: Sheet }) {
  const { items, groups, showNumbering = true, scoringMode, scaleLevels, allowSkipAll, cameraOnly, t } = props;
  const { answers, numbering, updateAnswer } = sheet;
  return (
    <div key={sheet.resetKey}>
      {groupItems(items, groups).map(({ group, items: groupCriteria }, groupIndex) => (
        <div key={group?.id ?? 'ungrouped'} style={BLOCK_GAP}><AppearanceBlock appearance={props.appearance} kind="group" id={group?.id}>
        {/* PR 447: a sheet without groups shows its criteria at once; "Ungrouped criteria" is only a title next to real groups. */}
        <section aria-labelledby={groups.length > 0 ? `${titleId}-group-${groupIndex}` : undefined}>
          {groups.length > 0 && <h3 id={`${titleId}-group-${groupIndex}`}><RichText value={checklistLabel(group?.title ?? t('admin.checklists.ungroupedItems', 'Ungrouped criteria'), group ? numbering.groupNumbers.get(group.id) : undefined, showNumbering)} /></h3>}
          {groupCriteria.map((item) => (
            <PreviewCriterion key={item.id} item={item} number={showNumbering ? numbering.itemNumbers.get(item.id) ?? '' : ''} answer={answers[item.id]}
              levels={checklistItemLevels(item, scoringMode, scaleLevels)} scoringMode={scoringMode} allowSkip={allowSkipAll || item.allowSkip === true}
              cameraOnly={cameraOnly} appearance={props.appearance} onChange={(patch) => updateAnswer(item.id, patch)} t={t} />
          ))}
        </section>
        </AppearanceBlock></div>
      ))}
    </div>
  );
}

function PreviewFeedback({ props, titleId, sheet }: PartProps & { sheet: Sheet }) {
  const { t } = props;
  const { config, feedback, setFeedback } = sheet;
  if (!props.feedbackEnabled) return null;
  return (
    <div style={BLOCK_GAP}><AppearanceBlock appearance={props.appearance} kind="feedback"><section id={`${titleId}-feedback`} aria-label={t('checklistSessions.conduct.feedbackTitle', 'Structured feedback')}>
          <h3><RichText value={props.feedbackLayout?.title || t('checklistSessions.conduct.feedbackTitle', 'Structured feedback')} /></h3>
          <div style={{ display: 'grid', gap: 10 }}><FeedbackFields config={config} draft={feedback} onDraftChange={setFeedback} t={t} /></div>
        </section></AppearanceBlock></div>
  );
}

/** The parts of the sheet under its header, in the order the employee sees them. */
export function PreviewBody(part: PartProps & { sheet: Sheet }) {
  return (
    <>
      <PreviewContext {...part} />
      <PreviewGroups {...part} />
      <PreviewFeedback {...part} />
    </>
  );
}
