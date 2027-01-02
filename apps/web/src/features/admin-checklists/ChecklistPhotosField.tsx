import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { verticalListSortingStrategy } from '@dnd-kit/sortable';

import type { ChecklistPhotoSummary } from '../../shared/api/types.js';
import { CHECKLIST_PHOTO_ACCEPT, CHECKLIST_PHOTO_MAX_MB, MAX_CHECKLIST_PHOTOS } from '../../shared/checklistPhoto.js';
import { Button } from '../../shared/ui.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import { PHOTO_TAP_TARGET, PhotoRow } from './ChecklistPhotoRow.js';
import { DndContext, SortableContext, useFlatListDnd } from './ChecklistSortable.js';
import { useChecklistPhotos } from './useChecklistPhotos.js';

function ShowOnSheetSwitch({ checked, disabled, onChange, t }: { checked: boolean; disabled: boolean; onChange: (value: boolean) => void; t: TFunction }) {
  return (
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44 }}>
      <input type="checkbox" style={{ width: 18, height: 18, flex: 'none', margin: 0 }} checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span>{t('admin.checklists.photos.showOnSheet', 'Show images on the checklist')}</span>
    </label>
  );
}

type ListProps = {
  checklistId: string; photos: ChecklistPhotoSummary[]; title: string; disabled: boolean;
  dnd: ReturnType<typeof useFlatListDnd>;
  onCaption: (id: string, caption: string) => void; onMove: (from: number, to: number) => void; onRemove: (id: string) => void;
  t: TFunction;
};

function PhotoList({ checklistId, photos, title, disabled, dnd, onCaption, onMove, onRemove, t }: ListProps) {
  if (photos.length === 0) {
    return <p className="admin-form__hint" style={{ margin: 0, padding: '14px 12px', border: '1px dashed var(--color-border, #d9deea)', borderRadius: 10 }}>{t('admin.checklists.photos.empty', 'No images yet.')}</p>;
  }
  return (
    <DndContext {...dnd}>
      <SortableContext items={photos.map((photo) => photo.id)} strategy={verticalListSortingStrategy}>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
          {photos.map((photo, index) => (
            <PhotoRow key={photo.id} checklistId={checklistId} photo={photo} index={index} count={photos.length} title={title} disabled={disabled}
              onCaption={onCaption} onMove={onMove} onRemove={onRemove} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function PhotoError({ error, busy, onRetry, t }: { error: string; busy: boolean; onRetry: (() => void) | null; t: TFunction }) {
  return (
    <p role="alert" style={{ color: 'var(--color-danger, #dc2626)', margin: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
      <span>{error}</span>
      {onRetry && <button type="button" className="admin-btn admin-btn--sm" disabled={busy} style={{ minHeight: 44 }} onClick={onRetry}>{t('checklists.photoRetry', 'Retry')}</button>}
    </p>
  );
}

/**
 * PR 421/433: "Checklist form image" -- the extra pictures of the sheet in the builder -- upload (up to 6), caption, order (arrows and drag),
 * remove with confirmation. Every change is saved at once, like the cover; own state keeps the builder's form untouched.
 */
export function ChecklistPhotosField({ checklistId, title, photos: initial, disabled = false, onChange, showOnSheet = true, onShowOnSheetChange }: {
  checklistId: string;
  title: string;
  photos?: readonly ChecklistPhotoSummary[];
  disabled?: boolean;
  /** The builder's preview shows the same list. */
  onChange?: (photos: ChecklistPhotoSummary[]) => void;
  /** PR 437: the sheet shows the pictures when it is filled in (the box is part of the sheet settings, saved with Save). */
  showOnSheet?: boolean;
  onShowOnSheetChange?: (value: boolean) => void;
}) {
  const { t } = useTranslation();
  const { photos, busy, error, toRemove, setToRemove, retryFile, inputRef, onFile, upload, saveCaption, move, remove } = useChecklistPhotos({ checklistId, initial, onChange, t });
  const headingId = `checklist-photos-title-${checklistId}`;

  const dnd = useFlatListDnd({
    ids: photos.map((photo) => photo.id),
    nameOf: (id) => t('admin.checklists.photos.caption', 'Caption of image {{n}}', { n: photos.findIndex((photo) => photo.id === id) + 1 }),
    onMove: (from, to) => void move(from, to),
    t,
  });
  const full = photos.length >= MAX_CHECKLIST_PHOTOS;
  const removeIndex = toRemove ? photos.findIndex((photo) => photo.id === toRemove) : -1;

  return (
    <div role="group" aria-labelledby={headingId} style={{ display: 'grid', gap: 8 }}>
      <strong id={headingId}>{t('admin.checklists.photos.title', 'Checklist form image')} <span className="admin-form__hint">({photos.length}/{MAX_CHECKLIST_PHOTOS})</span></strong>
      {onShowOnSheetChange && <ShowOnSheetSwitch checked={showOnSheet} disabled={disabled} onChange={onShowOnSheetChange} t={t} />}
      {!showOnSheet && <p className="admin-form__hint" role="status" style={{ margin: 0 }}>{t('admin.checklists.photos.hiddenOnSheet', 'The images are not visible when the sheet is filled in.')}</p>}
      <p className="admin-form__hint" style={{ margin: 0 }}>
        {t('admin.checklists.photos.hint', 'Up to {{max}} images: JPEG, PNG, GIF or WEBP, up to {{maxMb}} MB each. The employee sees them on the sheet during the pass.', { max: MAX_CHECKLIST_PHOTOS, maxMb: CHECKLIST_PHOTO_MAX_MB })}
      </p>
      <PhotoList checklistId={checklistId} photos={photos} title={title} disabled={disabled || busy} dnd={dnd}
        onCaption={(id, caption) => void saveCaption(id, caption)} onMove={(from, to) => void move(from, to)} onRemove={setToRemove} t={t} />
      <input ref={inputRef} type="file" accept={CHECKLIST_PHOTO_ACCEPT} onChange={(event) => void onFile(event)} hidden aria-label={t('admin.checklists.photos.file', 'Image file')} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Button type="button" variant="secondary" size="sm" disabled={disabled || busy || full} onClick={() => inputRef.current?.click()} style={PHOTO_TAP_TARGET}>
          {t('admin.checklists.photos.add', 'Add image')}
        </Button>
        {full && <span className="admin-form__hint">{t('admin.checklists.photos.full', 'The maximum of {{max}} images is uploaded.', { max: MAX_CHECKLIST_PHOTOS })}</span>}
      </div>
      {error && <PhotoError busy={busy} error={error} onRetry={retryFile ? () => void upload(retryFile) : null} t={t} />}
      <ConfirmDialog
        open={toRemove !== null}
        title={t('admin.checklists.photos.removeTitle', 'Remove the image?')}
        message={t('admin.checklists.photos.removeMessage', 'Image {{n}} will disappear from the sheet. This cannot be undone.', { n: removeIndex + 1 })}
        confirmLabel={t('admin.checklists.photos.removeConfirm', 'Remove')}
        cancelLabel={t('admin.checklists.close', 'Close')}
        danger
        busy={busy}
        onConfirm={() => { if (toRemove) void remove(toRemove); }}
        onCancel={() => setToRemove(null)}
      />
    </div>
  );
}
