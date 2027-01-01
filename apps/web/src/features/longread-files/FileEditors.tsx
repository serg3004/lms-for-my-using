import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { plainText } from '../../shared/RichText.js';
import { AiDraftButton } from '../ai-assist/AiDraftButton.js';
import { RichTextField } from '../../shared/RichTextField.js';
import { useTranslation } from 'react-i18next';
import { createLongreadFiles, deleteLongreadFile, getLongreadFile, longreadPath, type LongreadFile, type LongreadImage } from '../../shared/api/longreads.js';
import { ApiClientError, uploadMaterialFileWithProgress } from '../../shared/apiClient.js';
import { acceptFiles, normalizeImageFile, prepareFiles, isAttachmentsContent, type FileCategory } from './model.js';
import { rejectionProblem, retryable, uploadProblem } from './problem.js';
import { LongreadMediaContext, MediaImage } from './Media.js';
import { UploadedPicker } from './ImagePick.js';
import type { ImageReplacement } from '../longread-character/ImageCharacterActions.js';
import { hasMotion } from '../longread-image-motion/motion.js';


export const emptyImage = (): LongreadImage => ({ fileId: null, alt: '', caption: '', width: 100, align: 'center' });
export function UploadPicker({ lessonId, image = false, multiple = false, category, label, hint, check, afterUpload = false, onCreated }: { lessonId: string; image?: boolean; multiple?: boolean; category?: FileCategory; label?: string; hint?: string; check?: (file: File) => Promise<string | null>; afterUpload?: boolean; onCreated: (files: LongreadFile[]) => void }) {
  const kind = category ?? (image ? 'image' : 'attachments');
  const media = kind === 'audio' || kind === 'video', font = kind === 'font';
  const createdCallback = useRef(onCreated); createdCallback.current = onCreated;
  const { t } = useTranslation(); const id = useId(); const [busy, setBusy] = useState(false), [status, setStatus] = useState(''), [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const [again, setAgain] = useState<File[] | null>(null), [dragging, setDragging] = useState(false), [percent, setPercent] = useState(0);
  // The upload is a function of its own, so "Retry" repeats exactly the same files after a failure.
  function start(chosen: File[]) {
    let files = chosen;
    const controller = new AbortController(); abort.current = controller;
    setBusy(true); setError(''); setAgain(null); setPercent(0); setStatus(t('longreadFiles.uploading', { percent: 0 }));
    return (async () => {
      if (kind === 'image') files = await Promise.all(files.map(normalizeImageFile));
      const refusal = check ? await check(files[0]!) : null;
      if (refusal) { setStatus(''); setError(refusal); return; }
      const created = await createLongreadFiles(lessonId, files.map((file) => ({ fileName: file.name, mimeType: file.type, sizeBytes: file.size })));
      if (!afterUpload) createdCallback.current(created);
      for (let i = 0; i < files.length; i++) {
        const fileId = created[i]!.id, path = `${longreadPath(lessonId)}/files/${encodeURIComponent(fileId)}`;
        await uploadMaterialFileWithProgress(fileId, files[i]!, (done) => { const all = Math.round((i * 100 + done) / files.length); setPercent(all); setStatus(t('longreadFiles.uploading', { percent: all })); }, { buffered: `${path}/content`, multipart: `${path}/multipart` }, controller.signal);
      }
      if (afterUpload) createdCallback.current(created);
      window.dispatchEvent(new CustomEvent('longread-files-updated', { detail: { lessonId } }));
      setPercent(100); setStatus(t('longreadFiles.uploaded'));
    })().catch((cause) => {
      if (cause instanceof DOMException && cause.name === 'AbortError') { setStatus(t('longreadFiles.cancelled')); setPercent(0); return; }
      const problem = uploadProblem(cause);
      setStatus(''); setError(t(problem === 'uploadFailed' ? 'longreadFiles.errors.upload' : `longreadFiles.problem.${problem}`));
      if (retryable(problem)) setAgain(chosen);
    }).finally(() => setBusy(false));
  }
  // The chosen or dropped files go through the same checks; a gallery takes several pictures at once (PR 635).
  function choose(selected: File[]) {
    if (!selected.length || busy) return;
    let files: File[]; try { files = prepareFiles(selected, kind, multiple && kind === 'image' ? 24 : undefined); } catch (cause) { setError(t(font ? 'longreadTheme.fontLimits' : media ? 'longreadMedia.formats' : `longreadFiles.errors.${cause instanceof Error ? cause.message : 'type'}`)); return; }
    void start(files);
  }
  const zone = image || kind === 'image' || media;
  return <div style={{ marginBlock: 12, minWidth: 0 }}>
    <label htmlFor={id} style={{ display: 'block' }}>{label ?? t(font ? 'longreadTheme.uploadFont' : media ? `longreadMedia.upload.${kind}` : kind === 'image' ? 'longreadFiles.uploadImage' : 'longreadFiles.uploadFiles')}</label>
    <div className={zone ? 'lr-dropzone' : undefined} data-dragging={dragging || undefined}
      onDragOver={(event) => { if (busy) return; event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
      onDrop={(event) => { event.preventDefault(); setDragging(false); choose([...event.dataTransfer.files]); }}>
      <input id={id} type="file" accept={acceptFiles(kind)} multiple={kind === 'attachments' || (multiple && kind === 'image')} disabled={busy} style={{ width: '100%', maxWidth: '100%', minHeight: 44 }} onChange={(event) => {
        const selected = [...event.currentTarget.files ?? []]; event.currentTarget.value = ''; choose(selected);
      }} />
      {zone && <p className="lr-dropzone__hint">{t(media ? `longreadFiles.dropHint_${kind}` : multiple ? 'longreadFiles.dropHintMany' : 'longreadFiles.dropHint')}</p>}
    </div>
    <small>{hint ?? t(font ? 'longreadTheme.fontLimits' : media ? 'longreadMedia.formats' : kind === 'image' ? 'longreadFiles.imageLimits' : 'longreadFiles.limits')}</small>
    {busy && <div className="lr-progress" role="progressbar" aria-label={t('longreadFiles.progress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><i style={{ inlineSize: `${percent}%` }} /></div>}
    {busy && <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} onClick={() => abort.current?.abort()}>{t('longreadFiles.cancel')}</button>}
    {status && <p role="status">{status}</p>}{error && <p role="alert">{error}{again && <>{' '}<button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} disabled={busy} onClick={() => void start(again)}>{t('longread.retry')}</button></>}</p>}
  </div>;
}
/** "Delete file": the uploaded file is removed for good (a file of a saved version stays), then the block drops its link. */
export function DeleteFileButton({ lessonId, fileId, onDeleted }: { lessonId: string; fileId: string; onDeleted: () => void }) {
  const { t } = useTranslation(); const [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  return <>
    <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} disabled={busy} onClick={() => {
      setBusy(true); setProblem('');
      deleteLongreadFile(lessonId, fileId).then(() => { window.dispatchEvent(new CustomEvent('longread-files-updated', { detail: { lessonId } })); onDeleted(); },
        (cause: unknown) => setProblem(t(cause instanceof ApiClientError && cause.status === 409 ? 'longreadFiles.deleteUsed' : 'longreadFiles.deleteFailed'))).finally(() => setBusy(false));
    }}>{t('longreadFiles.deleteFile')}</button>
    {problem && <p role="alert">{problem}</p>}
  </>;
}
export function FileStatus({ lessonId, fileId, onDelete }: { lessonId: string; fileId: string; onDelete?: () => void }) {
  const { t } = useTranslation(); const [file, setFile] = useState<LongreadFile | null>(null), [error, setError] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    const changed = (event: Event) => { if ((event as CustomEvent<{ lessonId: string }>).detail?.lessonId === lessonId) setRetry((n) => n + 1); };
    window.addEventListener('longread-files-updated', changed);
    return () => window.removeEventListener('longread-files-updated', changed);
  }, [lessonId]);
  useEffect(() => {
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try { const result = await getLongreadFile(lessonId, fileId, controller.signal); if (!controller.signal.aborted) { setFile(result); setError(false); if (!result.scanStatus || ['pending', 'scanning'].includes(result.scanStatus)) timer = setTimeout(() => void load(), 10000); } }
      catch { if (!controller.signal.aborted) setError(true); }
    }
    void load(); return () => { controller.abort(); clearTimeout(timer); };
  }, [lessonId, fileId, retry]);
  return <><span role="status" style={{ overflowWrap: 'anywhere' }}>{error ? <>{t('longreadFiles.unavailable')} <button type="button" onClick={() => setRetry((n) => n + 1)}>{t('longread.retry')}</button></> : `${file?.fileName ?? ''} · ${file?.scanStatus === 'rejected' ? t(`longreadFiles.problem.${rejectionProblem(file.scanReason)}`) : file?.scanStatus === 'available' && file.scanReason === 'builtin' ? t('longreadFiles.scan.builtin') : file?.scanStatus === 'pending' && file.scanReason === 'scanner_retry' ? t('longreadFiles.scan.waiting') : t(`longreadFiles.scan.${file?.scanStatus ?? 'pending'}`)}`}</span> {onDelete && <DeleteFileButton lessonId={lessonId} fileId={fileId} onDeleted={onDelete} />}</>;
}
const AnimateDialog = lazy(() => import('../longread-image-motion/AnimateDialog.js'));
export function ImageFields({ lessonId, image, onChange, onReplace, inBlockSettings = false }: { lessonId: string; image: LongreadImage; inBlockSettings?: boolean; onReplace?: ImageReplacement; onChange: (patch: Partial<LongreadImage>) => void }) {
  const { t } = useTranslation(), id = useId(), [animating, setAnimating] = useState(false);
  const current = useRef(image);
  current.current = image;
  if (!image || typeof image.alt !== 'string' || typeof image.caption !== 'string' || typeof image.width !== 'number' || typeof image.align !== 'string' || image.fileId !== null && typeof image.fileId !== 'string') return <p>{t('longread.unknownMessage')}</p>;
  return <div style={{ minWidth: 0 }}>
    <UploadPicker lessonId={lessonId} image afterUpload={inBlockSettings} label={inBlockSettings && image.fileId ? t('longreadBlockSettings.replaceImage') : undefined} onCreated={(files) => onChange({ fileId: files[0]!.id })} />
    <UploadedPicker lessonId={lessonId} current={image.fileId} moves={hasMotion(image.motion)} onPick={(fileId) => onChange({ fileId })} onCropped={(fileId) => onChange({ fileId, motion: undefined })} onDeleted={(fileId) => { if (current.current.fileId === fileId) onChange({ fileId: null }); }} />
    {image.fileId && <><FileStatus lessonId={lessonId} fileId={image.fileId} onDelete={() => onChange({ fileId: null })} />{!inBlockSettings && <LongreadMediaContext.Provider value={{ lessonId, version: null }}><MediaImage image={image} /></LongreadMediaContext.Provider>}
      <button type="button" className="admin-btn admin-btn--secondary" onClick={() => onChange({ fileId: null })}>{t('longreadFiles.removeImage')}</button>
      <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} aria-haspopup="dialog" onClick={() => setAnimating(true)}>{t(hasMotion(image.motion) ? 'longreadImageMotion.edit' : 'longreadImageMotion.open')}</button>
      {animating && <Suspense fallback={null}><AnimateDialog lessonId={lessonId} image={image} onReplace={onReplace && ((type, content) => { if (current.current.fileId === image.fileId) onReplace(type, content); setAnimating(false); })} onClose={() => setAnimating(false)} onSave={(motion) => { onChange({ motion }); setAnimating(false); }} /></Suspense>}</>}
    <label htmlFor={`${id}-alt`} style={{ display: 'block', marginBlockStart: 12 }}>{t('longreadFiles.alt')}</label><input id={`${id}-alt`} value={image.alt} maxLength={2000} disabled={image.decorative} aria-describedby={`${id}-alt-hint`} onChange={(event) => onChange({ alt: event.target.value })} />
    <small id={`${id}-alt-hint`}>{t('longreadBlockSettings.altHint')}</small>
    <label><input type="checkbox" checked={image.decorative ?? false} onChange={(event) => onChange({ decorative: event.target.checked })} /> {t('longreadBlockSettings.decorative')}</label>
    {inBlockSettings && image.fileId && !image.decorative && <AiDraftButton key={image.fileId} feature="image_description"
      text={plainText(image.caption)} label={t('longreadBlockSettings.suggestAlt')} onDraft={(alt) => {
        if (current.current.fileId === image.fileId && current.current.alt === image.alt && !current.current.decorative) onChange({ alt: alt.slice(0, 2000) });
      }} />}
    <RichTextField id={`${id}-caption`} label={t('longreadFiles.caption')} value={image.caption} maxLength={2000} onChange={(next) => onChange({ caption: next })} />
    <label htmlFor={`${id}-width`} style={{ display: 'block' }}>{t('longreadFiles.width')}</label><input id={`${id}-width`} type="number" min={10} max={100} value={image.width} onChange={(event) => onChange({ width: Number(event.target.value) })} />
    <label htmlFor={`${id}-align`} style={{ display: 'block' }}>{t(inBlockSettings ? 'longreadBlockSettings.imageAlign' : 'longreadFiles.align')}</label><select id={`${id}-align`} value={image.align} onChange={(event) => onChange({ align: event.target.value as LongreadImage['align'] })}>{(['start', 'center', 'end'] as const).map((value) => <option value={value} key={value}>{t(`longreadFiles.${value}`)}</option>)}</select>
  </div>;
}
export function CoverEditor({ lessonId, value, onChange, label }: { lessonId: string; value?: LongreadImage | null; onChange: (image: LongreadImage | null) => void; label: string }) {
  const { t } = useTranslation();
  return <details className="admin-card" style={{ marginBlock: 12, minWidth: 0 }}><summary style={{ minHeight: 44 }}>{label}</summary>
    {!value ? <button type="button" className="admin-btn admin-btn--secondary" onClick={() => onChange(emptyImage())}>{t('longreadFiles.addCover')}</button> : <>
      <ImageFields lessonId={lessonId} image={value} onChange={(patch) => onChange({ ...value, ...patch })} />
      <button type="button" className="admin-btn admin-btn--secondary" style={{ marginBlock: 12 }} onClick={() => onChange(null)}>{t('longreadFiles.removeCover')}</button>
    </>}
  </details>;
}
export function AttachmentEditor({ lessonId, files, onChange }: { lessonId: string; files: { fileId: string; label?: string }[]; onChange: (update: (previous: typeof files) => typeof files) => void }) {
  const { t } = useTranslation();
  if (!isAttachmentsContent({ files })) return <p>{t('longread.unknownMessage')}</p>;
  return <div><UploadPicker lessonId={lessonId} image={false} onCreated={(created) => onChange((previous) => [...previous, ...created.map((file) => ({ fileId: file.id, label: file.fileName }))])} />
    <ul style={{ paddingInlineStart: 20 }}>{files.map((file) => <li key={file.fileId} style={{ marginBlock: 12, overflowWrap: 'anywhere' }}><FileStatus lessonId={lessonId} fileId={file.fileId} onDelete={() => onChange((previous) => previous.filter((item) => item.fileId !== file.fileId))} />{' '}<button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44, maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'start' }} onClick={() => onChange((previous) => previous.filter((item) => item.fileId !== file.fileId))}>{t('longreadFiles.removeFile', { name: file.label ?? file.fileId })}</button></li>)}</ul>
  </div>;
}
