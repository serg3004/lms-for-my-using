import { createContext, lazy, Suspense, useContext, useEffect, useState } from 'react';
import { RichText, plainText } from '../../shared/RichText.js';
import { useTranslation } from 'react-i18next';
import { hasMotion } from '../longread-image-motion/motion.js';
import { getLongreadFile, getLongreadFileUrl, type LongreadImage } from '../../shared/api/longreads.js';

const MotionImage = lazy(() => import('../longread-image-motion/MotionImage.js'));
export type OfflineMedia = Record<string, { url: string; animated: boolean }>;
export const LongreadMediaContext = createContext<{ lessonId: string; version: number | null; offlineMedia?: OfflineMedia } | null>(null);
/** The address of a longread picture: checked by the server, renewed before it expires, retried while the file is still being scanned. */
export function useLongreadImageUrl(fileId: string | null) {
  const source = useContext(LongreadMediaContext);
  const [url, setUrl] = useState(''), [error, setError] = useState(false), [retry, setRetry] = useState(0);
  const [animated, setAnimated] = useState(false), [broken, setBroken] = useState(false);
  const lessonId = source?.lessonId, version = source?.version, offline = source?.offlineMedia;
  useEffect(() => {
    const changed = (event: Event) => { if ((event as CustomEvent<{ lessonId: string }>).detail?.lessonId === lessonId) setRetry((n) => n + 1); };
    window.addEventListener('longread-files-updated', changed);
    return () => window.removeEventListener('longread-files-updated', changed);
  }, [lessonId]);
  useEffect(() => {
    setUrl(''); setError(false); setAnimated(false); setBroken(false);
    if (offline || !fileId || !lessonId || version === undefined) return;
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined, tries = 0;
    async function load() {
      try {
        const result = await getLongreadFileUrl(lessonId!, fileId!, version!, controller.signal);
        if (!controller.signal.aborted) {
          setAnimated(result.animated === true);
          setUrl(result.url); setError(false);
          timer = setTimeout(() => void load(), Math.max(1, result.expiresIn - 10) * 1000);
        }
      } catch {
        if (controller.signal.aborted) return;
        if (version === null && tries++ < 40) {
          try {
            const file = await getLongreadFile(lessonId!, fileId!, controller.signal);
            if (file.scanStatus === 'pending' || file.scanStatus === 'scanning' || file.scanStatus === null) { timer = setTimeout(() => void load(), 10000); return; }
          } catch { /* A missing/foreign file remains unavailable. */ }
        }
        if (!controller.signal.aborted) { setUrl(''); setError(true); }
      }
    }
    void load(); return () => { controller.abort(); clearTimeout(timer); };
  }, [fileId, lessonId, version, retry, offline]);
  if (offline) {
    const file = fileId ? offline[fileId.toLowerCase()] : undefined;
    return { url: file?.url ?? '', animated: file?.animated ?? false, error: !file, failed: () => undefined, retry: () => undefined };
  }
  // `broken`: the API gave an address but the browser could not open it (PR 634: a storage address that is not reachable from the browser).
  return { url, animated, error, broken, failed: () => { setUrl(''); setError(true); setBroken(true); }, retry: () => setRetry((n) => n + 1) };
}

export function PrintMediaPlaceholder({ kind, caption }: { kind: 'video' | 'animation'; caption?: string }) {
  const { t } = useTranslation();
  return <div hidden className="lr-print-media">
    <svg aria-hidden="true" width="56" height="40" viewBox="0 0 56 40" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="1" y="1" width="54" height="38" rx="3" />
      <path d="M23 12v16l13-8z" />
    </svg>
    <div>{t(kind === 'video' ? 'longreadReader.printVideo' : 'longreadReader.printAnimation')}</div>
    {plainText(caption ?? '') && <RichText value={caption ?? ''} />}
  </div>;
}
export function MediaImage({ image }: { image: LongreadImage }) {
  const { t } = useTranslation();
  const { url, animated, error, broken, failed, retry } = useLongreadImageUrl(image.fileId);
  const setRetry = retry; const fileId = image.fileId;
  if (!fileId) return <p className="lr-empty">{t('longreadFiles.noImage')}</p>;
  return <figure style={{ width: `${image.width}%`, maxWidth: '100%', marginBlock: 16, marginInlineStart: image.align === 'start' ? 0 : 'auto', marginInlineEnd: image.align === 'end' ? 0 : 'auto', overflowWrap: 'anywhere' }}>
    {url && hasMotion(image.motion) ? <Suspense fallback={<img src={url} alt={image.decorative ? '' : image.alt} style={{ display: 'block', width: '100%', height: 'auto' }} />}><MotionImage url={url} alt={image.decorative ? '' : image.alt} motion={image.motion} onError={failed} /></Suspense>
      : url ? <img className={animated ? 'lr-no-print' : undefined} src={url} alt={image.decorative ? '' : image.alt} loading="lazy" decoding="async" style={{ display: 'block', width: '100%', maxWidth: '100%', height: 'auto' }} onError={failed} />
      : <p role="status">{t(error ? (broken ? 'longreadFiles.problem.storage' : 'longreadFiles.unavailable') : 'longreadFiles.checking')}{error && <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} onClick={setRetry}>{t('longread.retry')}</button>}</p>}
    {animated && <PrintMediaPlaceholder kind="animation" />}
    {plainText(image.caption) && <figcaption><RichText value={image.caption} /></figcaption>}
  </figure>;
}
export function MediaAttachment({ fileId, label }: { fileId: string; label?: string }) {
  const source = useContext(LongreadMediaContext), { t } = useTranslation(); const [busy, setBusy] = useState(false), [error, setError] = useState(false);
  if (source?.offlineMedia) return <p role="note">{t('longreadOffline.onlineMedia')}</p>;
  return <div style={{ overflowWrap: 'anywhere', marginBlock: 8 }}>
    <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44, maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'start' }} disabled={busy || !source} onClick={() => {
      if (!source) return; setBusy(true); setError(false);
      void getLongreadFileUrl(source.lessonId, fileId, source.version).then((result) => {
        const anchor = document.createElement('a'); anchor.href = result.url; anchor.rel = 'noopener noreferrer'; anchor.download = result.fileName; document.body.append(anchor); anchor.click(); anchor.remove();
      }).catch(() => setError(true)).finally(() => setBusy(false));
    }}>{busy ? t('longreadFiles.checking') : t('longreadFiles.download', { name: label || t('longreadFiles.file') })}</button>
    {error && <p role="alert">{t('longreadFiles.unavailable')}</p>}
  </div>;
}
