import { useRef, useState, type ChangeEvent } from 'react';
import type { TFunction } from 'i18next';

import { apiErrorText } from '../../shared/apiValidationMessage.js';
import {
  deleteChecklistPhoto,
  reorderChecklistPhotos,
  updateChecklistPhotoCaption,
  uploadChecklistPhoto,
} from '../../shared/api/checklists.js';
import type { ChecklistPhotoSummary } from '../../shared/api/types.js';
import { checklistPhotoErrorMessage, checklistUploadErrorMessage, isRetryableUploadError, validateChecklistPhoto } from '../../shared/checklistPhoto.js';

type Options = {
  checklistId: string;
  initial?: readonly ChecklistPhotoSummary[];
  onChange?: (photos: ChecklistPhotoSummary[]) => void;
  t: TFunction;
};

function usePhotoState({ initial, onChange }: Options) {
  const [photos, setPhotos] = useState<ChecklistPhotoSummary[]>(() => [...(initial ?? [])].sort((a, b) => a.order - b.order));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toRemove, setToRemove] = useState<string | null>(null);
  const [retryFile, setRetryFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function apply(next: ChecklistPhotoSummary[]) {
    setPhotos(next);
    onChange?.(next);
  }
  const fail = (err: unknown, fallback: string) => setError(apiErrorText(err, fallback));

  return { photos, busy, setBusy, error, setError, toRemove, setToRemove, retryFile, setRetryFile, inputRef, apply, fail };
}

type PhotoState = ReturnType<typeof usePhotoState>;

function uploadOperations({ photos, setBusy, setError, setRetryFile, apply }: PhotoState, { checklistId, t }: Options) {
  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const invalid = validateChecklistPhoto(file);
    if (invalid) { setError(checklistPhotoErrorMessage(invalid, t)); return; }
    await upload(file);
  }

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    setRetryFile(null);
    try {
      apply([...photos, await uploadChecklistPhoto(checklistId, file)]);
    } catch (err) {
      setError(checklistUploadErrorMessage(err, t('admin.checklists.photos.uploadError', 'Unable to upload the image.'), t));
      setRetryFile(isRetryableUploadError(err) ? file : null);
    } finally {
      setBusy(false);
    }
  }

  return { onFile, upload };
}

/** Caption and order: both are shown at once and taken back when the server refuses the order. */
function editOperations({ photos, setError, apply, fail }: PhotoState, { checklistId, t }: Options) {
  async function saveCaption(id: string, caption: string) {
    setError(null);
    try {
      const saved = await updateChecklistPhotoCaption(checklistId, id, caption);
      apply(photos.map((photo) => (photo.id === id ? saved : photo)));
    } catch (err) {
      fail(err, t('admin.checklists.photos.captionError', 'Unable to save the caption.'));
    }
  }

  async function move(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= photos.length) return;
    const before = photos;
    const next = [...photos];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved!);
    apply(next.map((photo, order) => ({ ...photo, order })));
    setError(null);
    try {
      await reorderChecklistPhotos(checklistId, next.map((photo) => photo.id));
    } catch (err) {
      apply(before);
      fail(err, t('admin.checklists.photos.moveError', 'Unable to change the order of the images.'));
    }
  }

  return { saveCaption, move };
}

/** The pictures of the sheet; every change is saved at once. */
export function useChecklistPhotos(options: Options) {
  const state = usePhotoState(options);
  const { photos, setBusy, setError, setToRemove, apply, fail } = state;
  const { checklistId, t } = options;

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    try {
      await deleteChecklistPhoto(checklistId, id);
      apply(photos.filter((photo) => photo.id !== id).map((photo, order) => ({ ...photo, order })));
    } catch (err) {
      fail(err, t('admin.checklists.photos.removeError', 'Unable to remove the image.'));
    } finally {
      setBusy(false);
      setToRemove(null);
    }
  }

  return { ...state, ...uploadOperations(state, options), ...editOperations(state, options), remove };
}
