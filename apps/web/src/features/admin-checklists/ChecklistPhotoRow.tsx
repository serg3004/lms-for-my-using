import { useEffect, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import type { ChecklistPhotoSummary } from '../../shared/api/types.js';
import { ChecklistPhotoImage } from '../../shared/ChecklistPhotoStrip.js';
import { CHECKLIST_PHOTO_CAPTION_MAX_LENGTH } from '../../shared/checklistPhoto.js';
import { RichTextField } from '../../shared/RichTextField.js';

export const PHOTO_TAP_TARGET: CSSProperties = { minWidth: 44, minHeight: 44 };

type ButtonProps = { index: number; count: number; onMove: (from: number, to: number) => void; onRemove: () => void; t: TFunction };

function PhotoRowButtons({ index, count, onMove, onRemove, t }: ButtonProps) {
  const n = index + 1;
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      <button className="ds-button ds-button--secondary ds-button--sm" style={PHOTO_TAP_TARGET} type="button" disabled={index === 0} aria-label={t('admin.checklists.photos.up', 'Image {{n}} up', { n })} onClick={() => onMove(index, index - 1)}>↑</button>
      <button className="ds-button ds-button--secondary ds-button--sm" style={PHOTO_TAP_TARGET} type="button" disabled={index === count - 1} aria-label={t('admin.checklists.photos.down', 'Image {{n}} down', { n })} onClick={() => onMove(index, index + 1)}>↓</button>
      <button className="ds-button ds-button--secondary ds-button--sm" style={PHOTO_TAP_TARGET} type="button" aria-label={t('admin.checklists.photos.remove', 'Remove image {{n}}', { n })} onClick={onRemove}>×</button>
    </div>
  );
}

/** PR 421: one row of the list: handle, thumbnail, caption, arrows, remove. */
export function PhotoRow({ checklistId, photo, index, count, title, disabled, onCaption, onMove, onRemove }: {
  checklistId: string; photo: ChecklistPhotoSummary; index: number; count: number; title: string; disabled: boolean;
  onCaption: (id: string, caption: string) => void; onMove: (from: number, to: number) => void; onRemove: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: photo.id, disabled });
  const [caption, setCaption] = useState(photo.caption);
  useEffect(() => { setCaption(photo.caption); }, [photo.caption]);
  const n = index + 1;
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform), transition,
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: 8,
    border: '1px solid var(--color-border, #d9deea)', borderRadius: 10, background: 'var(--color-surface, #fff)',
    ...(isDragging ? { opacity: 0.6, position: 'relative', zIndex: 2, boxShadow: '0 4px 16px rgb(0 0 0 / .2)' } : {}),
  };
  return (
    <li ref={setNodeRef} style={style}>
      {!disabled && (
        <button ref={setActivatorNodeRef} className="admin-drag" type="button" aria-label={t('admin.checklists.photos.drag', 'Drag image {{n}}', { n })} {...attributes} {...listeners}>⋮⋮</button>
      )}
      <div style={{ width: 56, aspectRatio: '1 / 1', flex: 'none', borderRadius: 8, overflow: 'hidden', background: 'var(--color-surface-muted, #eef2ff)' }}>
        <ChecklistPhotoImage checklistId={checklistId} photo={photo} alt={t('admin.checklists.photos.alt', 'Image {{n}} of the sheet “{{title}}”', { n, title })} />
      </div>
      <div style={{ flex: '1 1 160px', minWidth: 0 }}><RichTextField value={caption} maxLength={CHECKLIST_PHOTO_CAPTION_MAX_LENGTH} disabled={disabled} singleLine compact defaultAlign="center"
        label={t('admin.checklists.photos.caption', 'Caption of image {{n}}', { n })}
        onChange={setCaption} onBlur={() => { if (caption.trim() !== photo.caption) onCaption(photo.id, caption.trim()); }} /></div>
      {!disabled && <PhotoRowButtons count={count} index={index} onMove={onMove} onRemove={() => onRemove(photo.id)} t={t} />}
    </li>
  );
}
