import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiClientError } from '../../shared/apiClient.js';
import { deleteLongreadFile, listLongreadImages, type LongreadFile } from '../../shared/api/longreads.js';
import { LongreadMediaContext, useLongreadImageUrl } from './Media.js';
import { LibraryPicker } from '../longread-graphics/LibraryPicker.js';
import { CropButton } from '../longread-graphics/CropDialog.js';

const button = 'admin-btn admin-btn--secondary';

/** PR 635: the picture is seen on the page right after it is uploaded, with a reason and "Retry" when its address does not open. */
export function ImageThumb({ fileId, size = 160 }: { fileId: string; size?: number }) {
  const { t } = useTranslation();
  const { url, error, broken, failed, retry } = useLongreadImageUrl(fileId);
  return <div className="lr-thumb" style={{ maxInlineSize: size * 2 }}>
    {url ? <img src={url} alt="" loading="lazy" decoding="async" style={{ maxBlockSize: size }} onError={failed} />
      : <p role="status">{t(error ? (broken ? 'longreadFiles.problem.storage' : 'longreadFiles.unavailable') : 'longreadFiles.checking')}{error && <> <button type="button" className={button} onClick={retry}>{t('longread.retry')}</button></>}</p>}
  </div>;
}

/** "Choose from uploaded": the checked pictures of this longread, so a picture is not uploaded twice. */
export function UploadedPicker({ lessonId, onPick, onDeleted, current, moves, onCropped }: { lessonId: string; onPick: (fileId: string) => void; onDeleted?: (fileId: string) => void; current?: string | null; moves?: boolean; onCropped?: (fileId: string) => void }) {
  const { t } = useTranslation(), id = useId(), [problem, setProblem] = useState('');
  const [open, setOpen] = useState(false), [items, setItems] = useState<LongreadFile[] | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController(); setItems(null); setFailed(false);
    listLongreadImages(lessonId, controller.signal).then((list) => { if (!controller.signal.aborted) setItems(list); }, () => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [open, lessonId]);
  return <div style={{ marginBlock: 8 }}>
    <button type="button" className={button} style={{ minHeight: 44 }} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{t('longreadFiles.pickUploaded')}</button>
    {open && <div id={id} role="group" aria-label={t('longreadFiles.pickUploaded')}>
      {failed ? <p role="alert">{t('longreadFiles.uploadedFailed')}</p> : items === null ? <p role="status">{t('longreadFiles.checking')}</p> : items.length === 0 ? <p>{t('longreadFiles.uploadedEmpty')}</p>
        : <LongreadMediaContext.Provider value={{ lessonId, version: null }}><ul className="lr-uploaded">{items.map((file) => <li key={file.id}>
          <button type="button" className={button} onClick={() => { onPick(file.id); setOpen(false); }} aria-label={t('longreadFiles.useUploaded', { name: file.fileName })}>
            <ImageThumb fileId={file.id} size={72} /><span>{file.fileName}</span></button>
          <button type="button" className={button} style={{ minHeight: 44 }} aria-label={t('longreadFiles.deleteNamed', { name: file.fileName })} onClick={() => {
            setProblem('');
            deleteLongreadFile(lessonId, file.id).then(() => { setItems((list) => list?.filter((item) => item.id !== file.id) ?? null); window.dispatchEvent(new CustomEvent('longread-files-updated', { detail: { lessonId } })); onDeleted?.(file.id); },
              (cause: unknown) => setProblem(t(cause instanceof ApiClientError && cause.status === 409 ? 'longreadFiles.deleteUsed' : 'longreadFiles.deleteFailed')));
          }}>{t('longreadFiles.deleteFile')}</button></li>)}</ul></LongreadMediaContext.Provider>}
      {problem && <p role="alert">{problem}</p>}
    </div>}
    <LibraryPicker lessonId={lessonId} onPick={onPick} />
    {current && <CropButton key={current} lessonId={lessonId} fileId={current} moves={moves} onDone={onCropped ?? onPick} />}
  </div>;
}
