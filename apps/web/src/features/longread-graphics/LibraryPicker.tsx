import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ARTWORK_IDS, type ArtworkId } from '@lms/shared/longread-visual';
import { getPictureBytes, listPictureLibrary, longreadTarget, type LibraryPicture } from '../../shared/api/longreads.js';
import { LongreadMediaContext, useLongreadImageUrl } from '../longread-files/Media.js';
import { uploadPicture } from '../longread-files/uploadPicture.js';
import { Artwork } from './Artwork.js';
import { artworkFile } from './artwork.js';
import './graphics.css';

const button = 'admin-btn admin-btn--secondary';
/** The accent of the page the picker is opened on, when it is a plain colour. */
const accentOf = (node: Element | null) => { const colour = node ? getComputedStyle(node).getPropertyValue('--color-primary').trim() : ''; return /^#[0-9a-f]{6}$/i.test(colour) ? colour : '#4f46e5'; };

function Thumb({ picture }: { picture: LibraryPicture }) {
  const { url, failed } = useLongreadImageUrl(picture.id);
  return url ? <img src={url} alt="" loading="lazy" decoding="async" onError={failed} /> : <span aria-hidden="true">…</span>;
}

/** The pictures of the other longreads; each is shown through its own longread. */
function Shared({ lessonId, onChoose, busy }: { lessonId: string; onChoose: (make: () => Promise<File>) => void; busy: boolean }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<LibraryPicture[] | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    listPictureLibrary(lessonId, controller.signal).then((list) => { if (!controller.signal.aborted) setItems(list); }, () => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [lessonId]);
  if (failed) return <p role="alert">{t('longreadFiles.uploadedFailed')}</p>;
  if (!items) return <p role="status">{t('longreadFiles.checking')}</p>;
  if (!items.length) return <p>{t('longreadGraphics.library.empty')}</p>;
  const take = (picture: LibraryPicture) => async () => {
    const { blob } = await getPictureBytes(longreadTarget(picture.longreadId), picture.id);
    return new File([blob], picture.fileName, { type: picture.mimeType });
  };
  return <ul className="lg-library">{items.map((picture) => <li key={picture.id}>
    <LongreadMediaContext.Provider value={{ lessonId: longreadTarget(picture.longreadId), version: null }}>
      <button type="button" className={button} disabled={busy} onClick={() => onChoose(take(picture))}><Thumb picture={picture} /><span>{picture.fileName}</span><small>{picture.longreadTitle}</small></button>
    </LongreadMediaContext.Provider></li>)}</ul>;
}

/** «Library» next to every picture field: the platform's illustrations and the pictures of the other longreads. */
export function LibraryPicker({ lessonId, onPick }: { lessonId: string; onPick: (fileId: string) => void }) {
  const { t } = useTranslation(), id = useId(), root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<'art' | 'shared' | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState(false);
  const choose = (make: () => Promise<File>) => {
    setBusy(true); setProblem(false);
    void make().then((file) => uploadPicture(lessonId, file)).then((created) => { onPick(created.id); setOpen(null); }, () => setProblem(true)).finally(() => setBusy(false));
  };
  return <div ref={root} style={{ marginBlock: 8 }}>
    <div className="admin-table-actions" role="group" aria-label={t('longreadGraphics.library.title')}>
      {(['art', 'shared'] as const).map((key) => <button key={key} type="button" className={button} style={{ minHeight: 44 }} aria-expanded={open === key} aria-controls={id} onClick={() => setOpen(open === key ? null : key)}>{t(`longreadGraphics.library.${key}`)}</button>)}
    </div>
    <div id={id}>
      {open === 'art' && <ul className="lg-library">{ARTWORK_IDS.map((art: ArtworkId) => <li key={art}><button type="button" className={button} disabled={busy} onClick={() => choose(() => artworkFile(art, accentOf(root.current)))}><Artwork id={art} /><span>{t(`longreadGraphics.art.${art}`)}</span></button></li>)}</ul>}
      {open === 'shared' && <Shared lessonId={lessonId} busy={busy} onChoose={choose} />}
    </div>
    {busy && <p role="status">{t('longreadGraphics.library.adding')}</p>}
    {problem && <p role="alert">{t('longreadFiles.errors.upload')}</p>}
  </div>;
}
