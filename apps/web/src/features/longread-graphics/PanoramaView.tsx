import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { LongreadPanorama } from '@lms/shared/longread-visual';
import { plainText, RichText } from '../../shared/RichText.js';
import { useLongreadImageUrl } from '../longread-files/Media.js';
import { drawView, seenAt, tilt, wrap } from './panorama.js';
import './graphics.css';

type Scene = LongreadPanorama['scenes'][number];
const STEP = 15;
const TURNS = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, STEP], ArrowDown: [0, -STEP] } as const;
const BUTTONS = [['ArrowLeft', '←', 'left'], ['ArrowUp', '↑', 'up'], ['ArrowDown', '↓', 'down'], ['ArrowRight', '→', 'right']] as const;

/** The photo drawn for the direction looked at; the size follows the box, sharp on a dense screen. */
function useDrawing(url: string, look: { yaw: number; pitch: number }, failed: () => void) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null), [size, setSize] = useState({ width: 0, height: 0 });
  const broken = useRef(failed); broken.current = failed;
  useEffect(() => {
    if (!url) return;
    const image = new Image();
    image.onload = () => setPhoto(image); image.onerror = () => broken.current();
    image.src = url;
    return () => { image.onload = null; image.onerror = null; };
  }, [url]);
  useEffect(() => {
    const node = canvas.current; if (!node) return;
    const measure = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure); observer.observe(node);
    return () => observer.disconnect();
  }, [photo]);
  useEffect(() => {
    const node = canvas.current, pen = node?.getContext('2d'); if (!node || !pen || !photo || !size.width) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    node.width = size.width * ratio; node.height = size.height * ratio;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawView(pen, photo, { width: photo.naturalWidth, height: photo.naturalHeight }, { ...look, ...size });
  }, [photo, size, look]);
  return { canvas, size, ready: Boolean(photo) };
}

/** One scene: drag it, use the arrows, press a point. */
function Look({ scene, open, onOpen }: { scene: Scene; open: string | null; onOpen: (id: string | null) => void }) {
  const { t } = useTranslation();
  const { url, error, retry, failed } = useLongreadImageUrl(scene.fileId);
  const [look, setLook] = useState({ yaw: 0, pitch: 0 });
  const { canvas, size, ready } = useDrawing(url, look, failed);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const turn = (yaw: number, pitch: number) => setLook((current) => ({ yaw: wrap(current.yaw + yaw), pitch: tilt(current.pitch + pitch) }));
  const move = (event: PointerEvent) => {
    const from = drag.current; if (!from) return;
    drag.current = { x: event.clientX, y: event.clientY };
    turn((from.x - event.clientX) * 0.2, (event.clientY - from.y) * 0.2);
  };
  const key = (event: KeyboardEvent) => { const by = TURNS[event.key as keyof typeof TURNS]; if (by) { event.preventDefault(); turn(by[0], by[1]); } };
  if (error) return <p role="alert">{t('longreadFiles.unavailable')} <button type="button" className="admin-btn admin-btn--secondary" onClick={retry}>{t('longread.retry')}</button></p>;
  return <>
    {!ready && <p role="status">{t('longreadFiles.checking')}</p>}
    <div className="lg-pano__view" role="group" aria-label={scene.alt || scene.title} data-yaw={Math.round(look.yaw)} tabIndex={0} onKeyDown={key} onPointerDown={(event) => { drag.current = { x: event.clientX, y: event.clientY }; }}
      onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <canvas ref={canvas} aria-hidden="true" />
      {scene.points.map((point) => { const at = seenAt({ ...look, ...size }, point.yaw, point.pitch); return <button key={point.id} type="button" className="lg-pano__point" hidden={!at} style={at ? { left: at.x, top: at.y } : undefined} aria-expanded={open === point.id}
        onPointerDown={(event) => event.stopPropagation()} onClick={() => onOpen(open === point.id ? null : point.id)}>{point.target ? '➜ ' : '● '}{point.label}</button>; })}
    </div>
    <div className="lg-pano__turns" role="group" aria-label={t('longreadGraphics.turn')}>
      {BUTTONS.map(([name, glyph, label]) => <button key={name} type="button" className="admin-btn admin-btn--secondary" aria-label={t(`longreadGraphics.turns.${label}`)} onClick={() => turn(TURNS[name][0], TURNS[name][1])}>{glyph}</button>)}
    </div>
  </>;
}

export default function PanoramaView({ content }: { content: LongreadPanorama }) {
  const { t } = useTranslation();
  const [sceneId, setSceneId] = useState<string | null>(null), [open, setOpen] = useState<string | null>(null);
  const scene = content.scenes.find((item) => item.id === sceneId) ?? content.scenes[0]!;
  const go = (id: string) => { setSceneId(id); setOpen(null); };
  const point = scene.points.find((item) => item.id === open);
  return <figure className="lg-pano">
    {content.scenes.length > 1 && <div className="lg-pano__scenes" role="group" aria-label={t('longreadGraphics.scenes')}>{content.scenes.map((item) => <button key={item.id} type="button" className="admin-btn admin-btn--secondary" aria-pressed={item.id === scene.id} onClick={() => go(item.id)}>{item.title}</button>)}</div>}
    {scene.fileId ? <Look key={scene.id} scene={scene} open={open} onOpen={setOpen} /> : <p>{t('longreadFiles.noImage')}</p>}
    {/* The same places as a list, so nothing depends on finding a point in the picture. */}
    {scene.points.length > 0 && <ul className="lg-pano__list" aria-label={t('longreadGraphics.points')}>{scene.points.map((item) => <li key={item.id}><button type="button" className="admin-btn admin-btn--secondary" aria-pressed={open === item.id} onClick={() => setOpen(open === item.id ? null : item.id)}>{item.label}</button></li>)}</ul>}
    <div className="lg-pano__panel" role="region" aria-live="polite" hidden={!point}>{point && <>
      <strong>{point.label}</strong>{point.text && <p>{point.text}</p>}
      {point.target && <button type="button" className="admin-btn admin-btn--primary" onClick={() => go(point.target!)}>{t('longreadGraphics.go', { name: content.scenes.find((item) => item.id === point.target)?.title ?? '' })}</button>}
    </>}</div>
    {plainText(content.caption) && <figcaption><RichText value={content.caption} /></figcaption>}
  </figure>;
}
