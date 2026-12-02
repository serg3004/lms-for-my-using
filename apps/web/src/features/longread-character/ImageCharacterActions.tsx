import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CHARACTER_ACTIONS, CHARACTER_HEROES, characterContentSchema, type LongreadCharacter } from '@lms/shared/longread-visual';
import { requestAnimationDraft } from '../../shared/api/ai.js';
import { createLongreadFiles, getLongreadFile, longreadPath, type LongreadImage } from '../../shared/api/longreads.js';
import { uploadMaterialFileWithProgress } from '../../shared/apiClient.js';
import { useAiFeature } from '../ai-assist/useAiFeature.js';
import { Character } from './Character.js';

export type ImageReplacement = (type: 'character' | 'animation', content: Record<string, unknown>) => void;

function suggestHero(label: string): LongreadCharacter['hero'] {
  if (/смайл|эмодзи|smil(?:ey|ie)|emoji|смайлик|笑脸|表情/u.test(label)) return 'smiley';
  if (/каск|helmet|hard[\s_-]?hat|дулыға|安全帽/u.test(label)) return 'worker';
  if (/robot|робот|机器人/u.test(label)) return 'robot';
  return 'person';
}

async function animationInput(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error('Image unavailable');
  const picture = await createImageBitmap(await response.blob());
  try {
    const scale = Math.min(1, 384 / Math.max(picture.width, picture.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.7).split(',')[1]!;
  } finally {
    picture.close();
  }
}

export function ImageCharacterActions({ lessonId, image, url, onReplace }: { lessonId: string; image: LongreadImage; url: string; onReplace: ImageReplacement }) {
  const { t } = useTranslation();
  const allowed = useAiFeature('image_animation');
  const [fileName, setFileName] = useState('');
  const [chosenHero, setHero] = useState<LongreadCharacter['hero']>();
  const [action, setAction] = useState<LongreadCharacter['action']>('run');
  const [alt, setAlt] = useState(image.decorative ? '' : image.alt);
  const [draft, setDraft] = useState<File>();
  const [preview, setPreview] = useState('');
  const [still, setStill] = useState('');
  const [play, setPlay] = useState(false);
  const [busy, setBusy] = useState(false);
  const live = useRef(false);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const [error, setError] = useState(false);
  const hero = chosenHero ?? suggestHero(`${image.alt} ${fileName}`.toLowerCase());
  const character = characterContentSchema.parse({ hero, action, alt: alt.trim() || t(`longreadCharacter.${hero}`) });
  useEffect(() => {
    if (!image.fileId) return;
    const controller = new AbortController();
    void getLongreadFile(lessonId, image.fileId, controller.signal).then((file) => setFileName(file.fileName)).catch(() => undefined);
    return () => controller.abort();
  }, [lessonId, image.fileId]);
  useEffect(() => {
    if (!draft) { setPreview(''); return; }
    const objectUrl = URL.createObjectURL(draft);
    setPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [draft]);

  async function generate() {
    setBusy(true); setError(false); setDraft(undefined); setPlay(false);
    try {
      const encoded = await animationInput(url);
      if (!live.current) return;
      const { webp } = await requestAnimationDraft({ feature: 'image_animation', action, image: encoded });
      if (!live.current) return;
      const file = new File([Uint8Array.from(atob(webp), (char) => char.charCodeAt(0))], 'animation.webp', { type: 'image/webp' });
      const bitmap = await createImageBitmap(file);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width; canvas.height = bitmap.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas unavailable');
        context.drawImage(bitmap, 0, 0);
        setStill(canvas.toDataURL());
      } finally {
        bitmap.close();
      }
      setDraft(file); setPlay(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function accept() {
    if (!draft || !alt.trim()) return;
    setBusy(true); setError(false);
    try {
      const [created] = await createLongreadFiles(lessonId, [{ fileName: draft.name, mimeType: draft.type, sizeBytes: draft.size }]);
      if (!created) throw new Error('Upload unavailable');
      const path = `${longreadPath(lessonId)}/files/${encodeURIComponent(created.id)}`;
      await uploadMaterialFileWithProgress(created.id, draft, () => undefined, { buffered: `${path}/content`, multipart: `${path}/multipart` });
      for (let attempt = 0; attempt < 20 && live.current; attempt++) {
        const file = await getLongreadFile(lessonId, created.id);
        if (!live.current) return;
        if (file.scanStatus === 'available') {
          onReplace('animation', { fileId: created.id, kind: 'image', loop: 'loop', alt: alt.trim(), caption: image.caption, width: image.width, align: image.align });
          return;
        }
        if (file.scanStatus === 'rejected') break;
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      throw new Error('Animation unavailable');
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return <details>
    <summary>{t('longreadCharacter.options')}</summary>
    <fieldset disabled={busy}>
      <label>{t('longreadCharacter.heroLabel')} <select value={hero} onChange={(event) => setHero(event.target.value as LongreadCharacter['hero'])}>
        {CHARACTER_HEROES.map((id) => <option key={id} value={id}>{t(`longreadCharacter.${id}`)}</option>)}
      </select></label>
      <label>{t('longreadCharacter.actionLabel')} <select value={action} onChange={(event) => { setAction(event.target.value as LongreadCharacter['action']); setDraft(undefined); }}>
        {CHARACTER_ACTIONS.map((id) => <option key={id} value={id}>{t(`longreadCharacter.${id}`)}</option>)}
      </select></label>
      <label>{t('longreadFiles.alt')} <input value={alt} maxLength={2000} onChange={(event) => setAlt(event.target.value)} /></label>
      <Character key={`${hero}:${action}`} value={character} preview />
      <button type="button" className="admin-btn" onClick={() => onReplace('character', character)}>{t('longreadCharacter.replace')}</button>
      {allowed && <button type="button" className="admin-btn" disabled={!url} onClick={() => void generate()}>{t('longreadCharacter.generate')}</button>}
      {allowed && draft && preview && <>
        <p role="status">{t('ai.draftNote')}</p>
        <img className="lrc-ai-still" style={{ display: 'block', maxWidth: '100%' }} src={still} alt={alt} />
        {play && <img className="lrc-ai-live lr-no-print" style={{ display: 'block', maxWidth: '100%' }} src={preview} alt={alt} />}
        <button type="button" className="admin-btn lrc-ai-play" onClick={() => setPlay(!play)}>{t(play ? 'longreadAnimation.pause' : 'longreadAnimation.play')}</button>
        <button type="button" className="admin-btn" disabled={!alt.trim()} onClick={() => void accept()}>{t('longreadCharacter.accept')}</button>
      </>}
    </fieldset>
    {busy && <p role="status">{t('ai.draftWorking')}</p>}
    {error && <p role="alert">{t('ai.draftError')}</p>}
  </details>;
}
