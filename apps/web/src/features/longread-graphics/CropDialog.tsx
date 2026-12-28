import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '../../shared/ui.js';
import { getLongreadFile, getPictureBytes } from '../../shared/api/longreads.js';
import { uploadPicture } from '../longread-files/uploadPicture.js';
import { cutArea, cutSide, dragCut, drawTurned, isMoving, shapeCut, turnedSize, NO_CUT, SHAPES, type Cut } from './crop.js';
import './graphics.css';

const button = 'admin-btn admin-btn--secondary';
type Source = { image: ImageBitmap; type: string; name: string } | 'moving' | 'failed' | null;

function useSource(lessonId: string, fileId: string) {
  const [source, setSource] = useState<Source>(null);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      // The name comes from the file's card: the bytes themselves are sent without one.
      const [{ blob }, file] = await Promise.all([getPictureBytes(lessonId, fileId, controller.signal), getLongreadFile(lessonId, fileId, controller.signal)]);
      if (isMoving(blob.type, new Uint8Array(await blob.slice(0, 4096).arrayBuffer()))) return 'moving' as const;
      return { image: await createImageBitmap(blob), type: blob.type, name: file.fileName.replace(/\.[^.]*$/, '') };
    })().then((next) => { if (!controller.signal.aborted) setSource(next); }, () => { if (!controller.signal.aborted) setSource('failed'); });
    return () => controller.abort();
  }, [lessonId, fileId]);
  return source;
}

/** The turned picture with the part that will be cut away shaded; a new frame can be dragged on it. */
function Preview({ image, turns, cut, onCut }: { image: ImageBitmap; turns: number; cut: Cut; onCut: (cut: Cut) => void }) {
  const { t } = useTranslation(), canvas = useRef<HTMLCanvasElement>(null), from = useRef<{ x: number; y: number } | null>(null);
  const full = turnedSize(image, turns), scale = Math.min(1, 640 / full.width, 420 / full.height);
  const size = { width: Math.max(1, Math.round(full.width * scale)), height: Math.max(1, Math.round(full.height * scale)) };
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const area = cutArea(size, cut);
    drawTurned(context, image, turns, size);
    context.fillStyle = 'rgba(15, 20, 35, 0.65)';
    context.beginPath(); context.rect(0, 0, size.width, size.height); context.rect(area.x, area.y, area.width, area.height); context.fill('evenodd');
    context.strokeStyle = '#fff'; context.lineWidth = 2; context.strokeRect(area.x + 1, area.y + 1, area.width - 2, area.height - 2);
  });
  const at = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
  };
  const drag = (event: PointerEvent<HTMLCanvasElement>) => { const next = from.current && dragCut(from.current, at(event)); if (next) onCut(next); };
  return <canvas ref={canvas} {...size} role="img" aria-label={t('longreadCrop.preview')}
    onPointerDown={(event) => { from.current = at(event); event.currentTarget.setPointerCapture(event.pointerId); }}
    onPointerMove={drag} onPointerUp={(event) => { drag(event); from.current = null; }} />;
}

async function cropped(source: Exclude<Source, string | null>, turns: number, cut: Cut): Promise<File> {
  const full = turnedSize(source.image, turns), whole = document.createElement('canvas'), part = document.createElement('canvas');
  Object.assign(whole, full);
  drawTurned(whole.getContext('2d')!, source.image, turns, full);
  const area = cutArea(full, cut);
  part.width = area.width; part.height = area.height;
  part.getContext('2d')!.drawImage(whole, area.x, area.y, area.width, area.height, 0, 0, area.width, area.height);
  const type = ['image/png', 'image/webp'].includes(source.type) ? source.type : 'image/jpeg';
  const blob = await new Promise<Blob | null>((resolve) => part.toBlob(resolve, type, 0.92));
  if (!blob) throw new Error('No picture');
  return new File([blob], `${source.name}-crop.${blob.type.split('/')[1]!.replace('jpeg', 'jpg')}`, { type: blob.type });
}

/** Stage 28.11: the picture is cropped and turned in the editor; the result is a new file, the old one stays. */
function CropForm({ lessonId, source, onClose, onDone }: { lessonId: string; source: Exclude<Source, string | null>; onClose: () => void; onDone: (fileId: string) => void }) {
  const { t } = useTranslation();
  const [turns, setTurns] = useState(0), [cut, setCut] = useState<Cut>(NO_CUT), [shape, setShape] = useState<keyof typeof SHAPES>('free');
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const turn = (step: number) => { setTurns((turns + step + 4) % 4); setCut(NO_CUT); setShape('free'); };
  const manual = (next: Cut) => { setCut(next); setShape('free'); };
  const untouched = turns === 0 && Object.values(cut).every((value) => value === 0);
  const save = () => {
    setBusy(true); setFailed(false);
    cropped(source, turns, cut).then((file) => uploadPicture(lessonId, file)).then((created) => { onDone(created.id); onClose(); }, () => { setFailed(true); setBusy(false); });
  };
  return <>
    <button type="button" className={button} onClick={() => turn(-1)}>↺ {t('longreadCrop.turnLeft')}</button> <button type="button" className={button} onClick={() => turn(1)}>↻ {t('longreadCrop.turnRight')}</button>
    <Preview image={source.image} turns={turns} cut={cut} onCut={manual} />
    <label>{t('longreadCrop.shape')} <select value={shape} onChange={(event) => { const next = event.target.value as keyof typeof SHAPES; setShape(next); setCut(shapeCut(turnedSize(source.image, turns), SHAPES[next])); }}>
      {(Object.keys(SHAPES) as (keyof typeof SHAPES)[]).map((key) => <option key={key} value={key}>{t(`longreadCrop.shapes.${key}`)}</option>)}</select></label>
    <div className="lg-crop-sides">{(['left', 'right', 'top', 'bottom'] as const).map((side) => <label key={side}>{t(`longreadCrop.sides.${side}`)}
      <input type="range" min={0} max={95} value={Math.round(cut[side])} onChange={(event) => manual(cutSide(cut, side, Number(event.target.value)))} /></label>)}</div>
    {failed && <p role="alert">{t('longreadCrop.failed')}</p>}
    <div className="ds-dialog__actions">
      <button type="button" className={button} onClick={onClose}>{t('longread.cancel')}</button>
      <button type="button" className="admin-btn admin-btn--primary" disabled={busy || untouched} onClick={save}>{t(busy ? 'longreadCrop.saving' : 'longreadCrop.save')}</button>
    </div>
  </>;
}

function CropWindow({ lessonId, fileId, moves, onClose, onDone }: { lessonId: string; fileId: string; moves?: boolean; onClose: () => void; onDone: (fileId: string) => void }) {
  const { t } = useTranslation(), id = useId(), source = useSource(lessonId, fileId);
  return <Dialog className="lg-crop" style={{ width: 'min(720px, calc(100vw - 32px))' }} labelledBy={id} onClose={onClose} open>
    <h2 id={id}>{t('longreadCrop.title')}</h2>
    {moves && <p>{t('longreadCrop.motion')}</p>}
    {source && typeof source !== 'string' ? <CropForm lessonId={lessonId} source={source} onClose={onClose} onDone={onDone} /> : <>
      <p role={source === 'failed' ? 'alert' : 'status'}>{t(source === 'moving' ? 'longreadCrop.moving' : source === 'failed' ? 'longreadCrop.failed' : 'longreadFiles.checking')}</p>
      <div className="ds-dialog__actions"><button type="button" className={button} onClick={onClose}>{t('longread.cancel')}</button></div>
    </>}
  </Dialog>;
}

export function CropButton(props: { lessonId: string; fileId: string; moves?: boolean; onDone: (fileId: string) => void }) {
  const { t } = useTranslation(), [open, setOpen] = useState(false);
  return <>
    <button type="button" className={button} style={{ minHeight: 44 }} aria-haspopup="dialog" onClick={() => setOpen(true)}>{t('longreadCrop.open')}</button>
    {open && <CropWindow {...props} onClose={() => setOpen(false)} />}
  </>;
}
