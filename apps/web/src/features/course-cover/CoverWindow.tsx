import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { deleteCourseCover, updateCourse, uploadCourseCover } from '../../shared/api/courses.js';
import { apiErrorText } from '../../shared/apiValidationMessage.js';
import { CHECKLIST_PHOTO_ACCEPT, checklistPhotoErrorMessage, validateChecklistPhoto } from '../../shared/checklistPhoto.js';
import { Segmented } from '../../shared/learning.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { CourseCover, CourseCoverPicker } from '../../shared/CourseCover.js';

type Mode = 'icon' | 'image' | 'auto';
type CoverCourse = { id: string; title: string; color?: string | null; coverIcon?: string | null; coverUpdatedAt?: string | null };

/** The preview of a file the person has just chosen (it is not uploaded until «Сохранить»); it is drawn on a canvas, so the file never becomes page markup. */
function ChosenPreview({ file }: { file: File }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = canvas.current;
    if (!target || typeof createImageBitmap !== 'function') return undefined;
    let active = true;
    void createImageBitmap(file).then((bitmap) => {
      const context = target.getContext('2d');
      if (active && context) {
        const scale = Math.max(target.width / bitmap.width, target.height / bitmap.height);
        context.drawImage(bitmap, (target.width - bitmap.width * scale) / 2, (target.height - bitmap.height * scale) / 2, bitmap.width * scale, bitmap.height * scale);
      }
      bitmap.close();
    }).catch(() => undefined);
    return () => { active = false; };
  }, [file]);
  return <canvas aria-hidden="true" height={150} ref={canvas} style={{ width: '100%', height: 150, display: 'block' }} width={600} />;
}

/** What «Сохранить» does for each choice: upload the file, or take the picture away and set (or clear) the icon and the colour. */
async function saveCover(course: CoverCourse, mode: Mode, file: File | null, pick: { color: string | null; coverIcon: string | null }) {
  if (mode === 'image') {
    if (file) await uploadCourseCover(course.id, file);
    return;
  }
  if (course.coverUpdatedAt) await deleteCourseCover(course.id);
  await updateCourse(course.id, mode === 'auto' ? { color: null, coverIcon: null } : { color: pick.color ?? 'purple', coverIcon: pick.coverIcon ?? 'book' });
}

/** The big preview of the window: the chosen file, the stored picture, or the icon on its colour. */
function CoverPreview({ course, mode, pick, chosen, showStored }: { course: CoverCourse; mode: Mode; pick: { color: string | null; coverIcon: string | null }; chosen: File | null; showStored: boolean }) {
  const shown = mode === 'auto' ? { color: course.color ?? null, coverIcon: null } : pick;
  if (mode === 'image' && chosen) return <ChosenPreview file={chosen} />;
  return <CourseCover color={shown.color} height={150} icon={shown.coverIcon} large picture={mode === 'image' && showStored ? { courseId: course.id, updatedAt: course.coverUpdatedAt } : undefined} />;
}

/** The picture part of the window: choose or replace the file, or take the picture away. */
function ImageChoice({ has, file, error, onFile, onRemove }: { has: boolean; file: File | null; error: string | null; onFile: (file: File) => void; onRemove: () => void }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const change = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (chosen) onFile(chosen);
  };
  return (
    <div className="fld">
      <label>{t('learn.cover.image')}</label>
      <input accept={CHECKLIST_PHOTO_ACCEPT} aria-label={t('learn.cover.file')} hidden onChange={change} ref={input} type="file" />
      <button className="drop" onClick={() => input.current?.click()} type="button">
        <LineIcon name="upload" size={20} />
        <b>{has || file ? t('learn.cover.replace') : t('learn.cover.choose')}</b>
        <small>{t('learn.cover.hint')}</small>
      </button>
      {(has || file) && <Button onClick={onRemove} size="sm" style={{ marginTop: 8 }} type="button" variant="secondary">{t('learn.cover.remove')}</Button>}
      {error && <p className="lr-msg" role="alert"><LineIcon name="flag" size={16} /> {error}</p>}
    </div>
  );
}

/**
 * Stage 28.3: «Обложка и иконка» (reference `dlg-cover`): a preview, the choice «Иконка / Изображение / Авто» and what belongs to it.
 * Stage 28.4: «Изображение» is the course's own picture (the file goes to the storage; icon and colour stay as the fallback).
 */
export function CoverWindow({ course, onClose, onSaved }: { course: CoverCourse; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>(course.coverUpdatedAt ? 'image' : course.coverIcon ? 'icon' : 'auto');
  const [pick, setPick] = useState<{ color: string | null; coverIcon: string | null }>({ color: course.color ?? null, coverIcon: course.coverIcon ?? null });
  const [file, setFile] = useState<File | null>(null);
  const [dropped, setDropped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasPicture = Boolean(course.coverUpdatedAt) && !dropped;

  function choose(next: File) {
    const invalid = validateChecklistPhoto(next);
    if (invalid) { setError(checklistPhotoErrorMessage(invalid, t)); return; }
    setError(null);
    setFile(next);
    setDropped(false);
  }

  async function save() {
    if (mode === 'image' && !file && !hasPicture) { setError(t('learn.cover.pickFirst')); return; }
    setBusy(true);
    setError(null);
    try {
      await saveCover(course, mode, file, pick);
      onSaved();
    } catch (err) { setError(apiErrorText(err, t('learn.cover.failed'))); setBusy(false); }
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('learn.cancel')}</Button>
        <Button disabled={busy} onClick={() => void save()} type="button">{t('learn.folderSave')}</Button>
      </>}
      onClose={onClose}
      open
      title={t('learn.cover.title')}
      wide
    >
      <div className="lr-covpv"><CoverPreview chosen={file} course={course} mode={mode} pick={pick} showStored={hasPicture} /></div>
      <div style={{ margin: '14px 0' }}>
        <Segmented
          label={t('learn.cover.title')}
          onChange={setMode}
          options={[{ value: 'icon', label: t('learn.cover.icon'), icon: 'star' }, { value: 'image', label: t('learn.cover.image'), icon: 'image' }, { value: 'auto', label: t('learn.cover.auto'), icon: 'refresh' }]}
          value={mode}
        />
      </div>
      {mode === 'auto' && <p className="lr-msg">{t('learn.cover.autoText')}</p>}
      {mode === 'icon' && <CourseCoverPicker color={pick.color} icon={pick.coverIcon} onChange={setPick} />}
      {mode === 'image' && <ImageChoice error={error} file={file} has={hasPicture} onFile={choose} onRemove={() => { setFile(null); setDropped(true); }} />}
      {mode !== 'image' && error && <p className="lr-msg" role="alert"><LineIcon name="flag" size={16} /> {error}</p>}
    </WindowFrame>
  );
}
