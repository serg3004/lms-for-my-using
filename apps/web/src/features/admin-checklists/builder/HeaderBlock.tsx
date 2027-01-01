import { RichDescriptionEditor } from '../../../shared/RichDescriptionEditor.js';
import { RichTextField } from '../../../shared/RichTextField.js';
import { BlockGear, GEAR_GUTTER } from '../ChecklistBlockSettings.js';
import { ChecklistCoverField } from '../ChecklistCoverField.js';
import { ChecklistPhotosField } from '../ChecklistPhotosField.js';
import { ChecklistSettingsForm } from '../ChecklistSettingsForm.js';
import type { BuilderModel } from './useBuilderModel.js';

/** PR 436: sizes of the row "thumbnail + images of the form" (inline: the CSS budget is spent). */
const IMAGES_ROW_GAP = 24;
const COVER_COLUMN_WIDTH = 260;
const PHOTOS_COLUMN_MIN = 320;
const PHOTOS_COLUMN_MAX = 520;

/** Title, description and pictures of the sheet. */
export function HeaderBlock({ m }: { m: BuilderModel }) {
  const { checklist, draft, set, block, access, t } = m;
  const disabled = !access.canEdit;
  return <ChecklistSettingsForm style={{ ...block.look('header', null), position: 'relative' }}>
    <BlockGear corner target={{ kind: 'header', id: null, name: t('admin.checklists.appearance.kind.header') }} active={block.target?.kind === 'header'} onOpen={block.open} t={t} />
    <div style={{ paddingInlineEnd: GEAR_GUTTER, minWidth: 0 }}><RichTextField id="checklist-title" label={t('admin.checklists.field.title', 'Title')} value={draft.title} onChange={set.title} maxLength={200} singleLine compact disabled={disabled} /></div>
    <RichDescriptionEditor id="checklist-description" label={t('admin.checklists.field.description', 'Description')} value={draft.description} onChange={set.description} disabled={disabled} />
    {/* PR 433/436: the thumbnail on the left and the images of the form right next to it (one row, 24 px apart); one under the other on a narrow screen. */}
    <div data-testid="checklist-images" style={{ display: 'flex', flexWrap: 'wrap', gap: IMAGES_ROW_GAP, alignItems: 'flex-start' }}>
      <div style={{ flex: `0 1 ${COVER_COLUMN_WIDTH}px`, minWidth: 0, maxWidth: '100%' }}>
        <ChecklistCoverField checklistId={checklist.id} title={checklist.title} coverUpdatedAt={checklist.coverUpdatedAt} />
      </div>
      <div style={{ flex: `1 1 ${PHOTOS_COLUMN_MIN}px`, minWidth: 0, maxWidth: PHOTOS_COLUMN_MAX }}>
        <ChecklistPhotosField checklistId={checklist.id} title={checklist.title} photos={checklist.photos} disabled={disabled} onChange={m.extras.setSheetPhotos} showOnSheet={draft.showSheetPhotos} onShowOnSheetChange={set.showSheetPhotos} />
      </div>
    </div>
  </ChecklistSettingsForm>;
}
