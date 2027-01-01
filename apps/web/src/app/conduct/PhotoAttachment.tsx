import { useId, useRef, useState, type ChangeEvent } from 'react';
import type { TFunction } from 'i18next';
import { ApiClientError, uploadChecklistItemPhotoWithProgress } from '../../shared/apiClient.js';
import type { ChecklistInstanceSummary, ChecklistItemResultSummary, ChecklistItemSummary } from '../../shared/api/types.js';
import { CHECKLIST_PHOTO_ACCEPT, checklistPhotoErrorMessage, checklistPhotoHint, validateChecklistPhoto } from '../../shared/checklistPhoto.js';
import { attachPhoto, removePhoto as removeItemPhoto } from '../../shared/offline/checklistOffline.js';
import { Button } from '../../shared/ui.js';
import { ChecklistPhotoProof } from '../ChecklistPhotoProof.js';
import { COLORS } from './colors.js';

type Props = {
  instanceId: string;
  item: ChecklistItemSummary;
  result: ChecklistItemResultSummary | undefined;
  cameraOnly: boolean;
  editable: boolean;
  busy: boolean;
  onUploadingChange: (uploading: boolean) => void;
  onUploaded: (instance: ChecklistInstanceSummary) => void;
  onError: (message: string) => void;
  onConflict: () => void;
  t: TFunction;
};

/** Sending and removing the photo of one criterion. */
function usePhotoUpload({ instanceId, item, onUploadingChange, onUploaded, onError, onConflict, t }: Props) {
  const [progress, setProgress] = useState<number | null>(null);
  async function attach(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const invalid = validateChecklistPhoto(file);
    if (invalid) { onError(checklistPhotoErrorMessage(invalid, t)); return; }
    setProgress(0);
    onUploadingChange(true);
    try {
      const updated = await attachPhoto(instanceId, item.id, file, () => uploadChecklistItemPhotoWithProgress(instanceId, item.id, file, setProgress));
      onUploaded(updated);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) onConflict();
      else onError(err instanceof ApiClientError ? err.message : t('checklists.photoUploadError', 'Unable to attach this photo.'));
    } finally {
      setProgress(null);
      onUploadingChange(false);
    }
  }
  async function remove() {
    onUploadingChange(true);
    try {
      onUploaded(await removeItemPhoto(instanceId, item.id));
    } catch (err) {
      onError(err instanceof ApiClientError ? err.message : t('checklists.photoRemoveError', 'Unable to remove this photo.'));
    } finally {
      onUploadingChange(false);
    }
  }
  return { progress, attach, remove };
}

// PR 406а: no thumbnail here either; the picture opens in a dialog on request (ChecklistPhotoProof).
// (Earlier note: deliberately never renders an `<img>` thumbnail (neither the already-uploaded photo fetched
// back from the API nor a local-file blob: preview): every value this component could put into
// an `<img src>` -- a signed URL fetched from our API, and even a same-origin blob: URL created
// via URL.createObjectURL() and gated on an explicit protocol check -- still tripped CodeQL's
// XSS query in this file regardless of how it was re-derived or sanitized. A checkmark/progress
// indicator conveys the same information (nothing attached / uploading / attached) without ever
// binding a DOM sink to a non-literal value. ChecklistReviewPhotoEvidence.tsx (the async
// post-submission review queue) still renders the real photo for review.
export function PhotoAttachment(props: Props) {
  const { instanceId, item, result, cameraOnly, editable, busy, t } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const { progress, attach, remove } = usePhotoUpload(props);
  const hintId = useId();
  const canAct = editable && !busy && progress === null;
  const pick = () => inputRef.current?.click();
  return (
    <div style={{ marginTop: 12 }}>
      <input ref={inputRef} type="file" accept={CHECKLIST_PHOTO_ACCEPT} {...(cameraOnly ? { capture: 'environment' as const } : {})} onChange={(e) => void attach(e)} disabled={!canAct} style={{ display: 'none' }} />
      {result?.photoFileName && progress === null ? (
        <ChecklistPhotoProof instanceId={instanceId} itemId={item.id} fileName={result.photoFileName} canChange={canAct} onReplace={pick} onRemove={() => void remove()} t={t} />
      ) : (
        <Button type="button" size="sm" variant="secondary" disabled={!canAct} aria-describedby={hintId} onClick={pick} style={{ minHeight: 44 }}>
          {progress !== null
            ? t('checklistSessions.conduct.photoUploading', 'Uploading... {{progress}}%', { progress })
            : t('checklists.photoAttach', 'Attach photo')}
        </Button>
      )}
      <p id={hintId} style={{ fontSize: 12, color: COLORS.muted, margin: '6px 0 0' }}>{checklistPhotoHint(cameraOnly, t)}</p>
    </div>
  );
}
