import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IMAGE_CALLOUT_KINDS, IMAGE_MOTION_MODES, IMAGE_MOTION_PRESETS, IMAGE_PART_MOTIONS, IMAGE_PART_SHAPES, MAX_FREE_POINTS, MAX_IMAGE_CALLOUTS, MAX_IMAGE_PARTS, MAX_IMAGE_STEPS, imageMotionSchema, type LongreadImageMotion } from '@lms/shared/longread-visual';
import { Dialog } from '../../shared/ui.js';
import type { LongreadImage } from '../../shared/api/longreads.js';
import { LongreadMediaContext, useLongreadImageUrl } from '../longread-files/Media.js';
import { ImageCharacterActions, type ImageReplacement } from '../longread-character/ImageCharacterActions.js';
import MotionImage from './MotionImage.js';
import { emptyMotion, newId } from './motion.js';
import './animate-dialog.css';

type Motion = LongreadImageMotion;
type Part = Motion['parts'][number];
type Callout = Motion['callouts'][number];
type Point = { x: number; y: number };
const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
const round = (value: number) => Math.round(value * 10) / 10;

/** The window of the «Animate» button: ready movements, movement by parts, and steps with callouts. Local movements are stored as block settings. */
export default function AnimateDialog({ lessonId, image, onClose, onSave, onReplace }: { lessonId: string; image: LongreadImage; onClose: () => void; onSave: (motion: Motion | undefined) => void; onReplace?: ImageReplacement }) {
  return <LongreadMediaContext.Provider value={{ lessonId, version: null }}><Body lessonId={lessonId} image={image} onReplace={onReplace} onClose={onClose} onSave={onSave} /></LongreadMediaContext.Provider>;
}

function Body({ lessonId, image, onClose, onSave, onReplace }: { lessonId: string; image: LongreadImage; onClose: () => void; onSave: (motion: Motion | undefined) => void; onReplace?: ImageReplacement }) {
  const { t } = useTranslation(), id = useId(), titleId = `${id}-title`;
  const { url, error } = useLongreadImageUrl(image.fileId);
  const [draft, setDraft] = useState<Motion>(() => image.motion ?? emptyMotion());
  const [replay, setReplay] = useState(0);
  const first = useRef<HTMLButtonElement>(null);
  const patch = (next: Partial<Motion>) => setDraft((current) => ({ ...current, ...next }));
  const check = useMemo(() => imageMotionSchema.safeParse(draft), [draft]);
  const alt = image.decorative ? '' : image.alt;
  useEffect(() => { first.current?.focus(); }, []);
  const tab = draft.mode;

  return <Dialog open onClose={onClose} labelledBy={titleId} initialFocusRef={first} className="am-dialog">
    <div className="am">
      <h2 id={titleId}>{t('longreadImageMotion.title')}</h2>
      <div role="tablist" aria-label={t('longreadImageMotion.modes')} className="am-tabs">
        {IMAGE_MOTION_MODES.map((mode, index) => <button key={mode} ref={index === 0 ? first : undefined} type="button" role="tab" id={`${id}-tab-${mode}`} aria-selected={tab === mode} aria-controls={`${id}-panel`}
          tabIndex={tab === mode ? 0 : -1} className="admin-btn admin-btn--secondary am-tab" onClick={() => patch({ mode })}
          onKeyDown={(event) => { const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0; if (step) { const next = IMAGE_MOTION_MODES[(index + step + IMAGE_MOTION_MODES.length) % IMAGE_MOTION_MODES.length]!; patch({ mode: next }); document.getElementById(`${id}-tab-${next}`)?.focus(); } }}>{t(`longreadImageMotion.mode.${mode}`)}</button>)}
      </div>
      <div className="am-grid">
        <div className="am-preview">
          {url ? <Preview replay={replay} url={url} alt={alt} draft={draft} patch={patch} /> : <p role="status">{t(error ? 'longreadFiles.unavailable' : 'longreadFiles.checking')}</p>}
          <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} onClick={() => setReplay((n) => n + 1)}>{t('longreadImageMotion.replay')}</button>
        </div>
        <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`} className="am-panel">
          {tab === 'preset' && <PresetPanel url={url} draft={draft} patch={patch} />}
          {tab === 'parts' && <PartsPanel draft={draft} patch={patch} />}
          {tab === 'steps' && <StepsPanel draft={draft} patch={patch} />}
          <Common draft={draft} patch={patch} />
        </div>
      </div>
      {!check.success && <p role="alert" className="am-error">{t(tab === 'parts' ? 'longreadImageMotion.needPart' : tab === 'steps' ? 'longreadImageMotion.needStep' : 'longreadImageMotion.invalid')}</p>}
      {onReplace && <ImageCharacterActions key={image.fileId} lessonId={lessonId} image={image} url={url} onReplace={onReplace} />}
      <div className="am-actions">
        <button type="button" className="admin-btn admin-btn--primary" style={{ minHeight: 44 }} disabled={!check.success || !url} onClick={() => check.success && onSave(check.data)}>{t('longreadImageMotion.save')}</button>
        <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} onClick={onClose}>{t('longreadImageMotion.cancel')}</button>
        {image.motion && <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} onClick={() => onSave(undefined)}>{t('longreadImageMotion.remove')}</button>}
      </div>
    </div>
  </Dialog>;
}

function Common({ draft, patch }: { draft: Motion; patch: (next: Partial<Motion>) => void }) {
  const { t } = useTranslation(), id = useId();
  return <div className="am-fields">
    <label htmlFor={`${id}-speed`}>{t('longreadImageMotion.speed')}</label>
    <select id={`${id}-speed`} value={draft.speed} onChange={(event) => patch({ speed: event.target.value as Motion['speed'] })}>{(['slow', 'normal', 'fast'] as const).map((value) => <option key={value} value={value}>{t(`longreadImageMotion.speeds.${value}`)}</option>)}</select>
    <label htmlFor={`${id}-repeat`}>{t('longreadImageMotion.repeat')}</label>
    <select id={`${id}-repeat`} value={draft.repeat} onChange={(event) => patch({ repeat: event.target.value as Motion['repeat'] })}>{(['once', 'loop'] as const).map((value) => <option key={value} value={value}>{t(`longreadImageMotion.repeats.${value}`)}</option>)}</select>
    <label htmlFor={`${id}-print`}>{t('longreadImageMotion.printFrame')}</label>
    <select id={`${id}-print`} value={draft.printFrame} onChange={(event) => patch({ printFrame: event.target.value as Motion['printFrame'] })}>{(['start', 'end'] as const).map((value) => <option key={value} value={value}>{t(`longreadImageMotion.printFrames.${value}`)}</option>)}</select>
    <small>{t('longreadImageMotion.reduceHint')}</small>
  </div>;
}

function PresetPanel({ url, draft, patch }: { url: string; draft: Motion; patch: (next: Partial<Motion>) => void }) {
  const { t } = useTranslation();
  return <div>
    <p>{t('longreadImageMotion.pick')}</p>
    <div className="am-presets" role="group" aria-label={t('longreadImageMotion.presets')}>
      {IMAGE_MOTION_PRESETS.map((preset) => <button key={preset} type="button" className="am-preset" aria-pressed={draft.preset === preset} onClick={() => patch({ preset })}>
        <span className="am-thumb" aria-hidden="true">{url && <MotionImage compact url={url} alt="" motion={{ ...emptyMotion(), preset, speed: 'fast', repeat: 'loop' }} />}</span>
        <span>{t(`longreadImageMotion.preset.${preset}`)}</span>
      </button>)}
    </div>
  </div>;
}

/** The preview with the drawing layer on top, for the tabs that point at places on the picture. */
function Preview({ url, alt, draft, patch, replay }: { url: string; alt: string; draft: Motion; patch: (next: Partial<Motion>) => void; replay: number }) {
  const { t } = useTranslation();
  const layer = useRef<SVGSVGElement>(null);
  const [tool, setTool] = useState<Part['shape'] | null>(null), [start, setStart] = useState<Point | null>(null), [now, setNow] = useState<Point | null>(null), [free, setFree] = useState<Point[]>([]);
  const [placing, setPlacing] = useState<string | null>(null);
  useEffect(() => {
    const on = (event: Event) => { const detail = (event as CustomEvent<{ tool?: Part['shape'] | null; placing?: string | null }>).detail; if ('tool' in detail) { setTool(detail.tool ?? null); setFree([]); setStart(null); } if ('placing' in detail) setPlacing(detail.placing ?? null); };
    window.addEventListener('am-tool', on); return () => window.removeEventListener('am-tool', on);
  }, []);
  const at = (event: { clientX: number; clientY: number }): Point => {
    const rect = layer.current!.getBoundingClientRect();
    return { x: round(clamp(((event.clientX - rect.left) / (rect.width || 1)) * 100)), y: round(clamp(((event.clientY - rect.top) / (rect.height || 1)) * 100)) };
  };
  const addPart = (shape: Part['shape'], points: Point[]) => {
    if (draft.parts.length >= MAX_IMAGE_PARTS) return;
    patch({ parts: [...draft.parts, { id: newId(), shape, points, motion: 'sway', delay: 0 }] });
  };
  const finishFree = () => { if (free.length >= 3) addPart('free', free); setFree([]); setTool(null); window.dispatchEvent(new CustomEvent('am-tool-done')); };
  const active = tool !== null || placing !== null;
  const overlay = draft.mode === 'preset' ? null : <svg ref={layer} className="am-layer" viewBox="0 0 100 100" preserveAspectRatio="none" data-active={active ? '' : undefined}
    onPointerDown={(event) => {
      if (placing) { const p = at(event); patch({ callouts: draft.callouts.map((c) => c.id === placing ? { ...c, x: clamp(p.x, 0, 100 - (c.kind === 'marker' ? 0 : c.w)), y: clamp(p.y, 0, 100 - (c.kind === 'marker' ? 0 : c.h)) } : c) }); setPlacing(null); window.dispatchEvent(new CustomEvent('am-tool-done')); return; }
      if (tool === 'rect' || tool === 'ellipse') { (event.currentTarget as Element).setPointerCapture?.(event.pointerId); setStart(at(event)); setNow(at(event)); }
      if (tool === 'free') { const p = at(event); if (free.length >= 3 && Math.hypot(p.x - free[0]!.x, p.y - free[0]!.y) < 3) finishFree(); else if (free.length < MAX_FREE_POINTS) setFree([...free, p]); }
    }}
    onPointerMove={(event) => { if (start) setNow(at(event)); }}
    onPointerUp={(event) => { if (start && tool && tool !== 'free') { const end = at(event); if (Math.abs(end.x - start.x) > 2 && Math.abs(end.y - start.y) > 2) addPart(tool, [start, end]); setStart(null); setNow(null); setTool(null); window.dispatchEvent(new CustomEvent('am-tool-done')); } }}>
    {draft.mode === 'parts' && draft.parts.map((part, index) => <Shape key={part.id} part={part} index={index} />)}
    {start && now && tool && tool !== 'free' && <Shape part={{ id: 'draw', shape: tool, points: [start, now], motion: 'sway', delay: 0 }} index={-1} />}
    {free.length > 0 && <polyline points={free.map((p) => `${p.x},${p.y}`).join(' ')} className="am-shape" />}
  </svg>;
  // While a shape is being drawn the preview shows the picture without movement, so the pointer lands on what the author sees.
  const shown: Motion = active ? { ...draft, mode: 'steps', steps: [{ scale: 100, x: 0, y: 0, rotate: 0, opacity: 100 }], callouts: draft.mode === 'steps' ? draft.callouts : [] } : draft;
  return <div className="am-stage">
    <MotionImage key={replay} url={url} alt={alt} motion={shown} draw={overlay} />
    {free.length >= 3 && <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} onClick={finishFree}>{t('longreadImageMotion.finishContour')}</button>}
    <p className="am-sr" role="status">{tool ? t(`longreadImageMotion.drawing.${tool}`) : placing ? t('longreadImageMotion.placingHint') : ''}</p>
  </div>;
}
function Shape({ part, index }: { part: Part; index: number }) {
  const xs = part.points.map((p) => p.x), ys = part.points.map((p) => p.y), x1 = Math.min(...xs), x2 = Math.max(...xs), y1 = Math.min(...ys), y2 = Math.max(...ys);
  return <g>
    {part.shape === 'rect' && <rect x={x1} y={y1} width={x2 - x1} height={y2 - y1} className="am-shape" />}
    {part.shape === 'ellipse' && <ellipse cx={(x1 + x2) / 2} cy={(y1 + y2) / 2} rx={(x2 - x1) / 2} ry={(y2 - y1) / 2} className="am-shape" />}
    {part.shape === 'free' && <polygon points={part.points.map((p) => `${p.x},${p.y}`).join(' ')} className="am-shape" />}
    {index >= 0 && <text x={x1 + 1} y={y1 + 5} className="am-num">{index + 1}</text>}
  </g>;
}

/** Tells the preview to start or stop a pointer tool; the preview and the panel are siblings, so they talk by events. */
function useTool(): [Part['shape'] | null, string | null, (tool: Part['shape'] | null, placing?: string | null) => void] {
  const [tool, setTool] = useState<Part['shape'] | null>(null), [placing, setPlacing] = useState<string | null>(null);
  useEffect(() => { const done = () => { setTool(null); setPlacing(null); }; window.addEventListener('am-tool-done', done); return () => window.removeEventListener('am-tool-done', done); }, []);
  const set = (next: Part['shape'] | null, nextPlacing: string | null = null) => { setTool(next); setPlacing(nextPlacing); window.dispatchEvent(new CustomEvent('am-tool', { detail: { tool: next, placing: nextPlacing } })); };
  return [tool, placing, set];
}

function NumberField({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void }) {
  const id = useId();
  return <span className="am-number"><label htmlFor={id}>{label}</label><input id={id} type="number" inputMode="decimal" min={min} max={max} step={step} value={value} onChange={(event) => onChange(clamp(Number(event.target.value), min, max))} /></span>;
}

function PartsPanel({ draft, patch }: { draft: Motion; patch: (next: Partial<Motion>) => void }) {
  const { t } = useTranslation();
  const [tool, , setTool] = useTool();
  const update = (index: number, next: Partial<Part>) => patch({ parts: draft.parts.map((part, i) => i === index ? { ...part, ...next } : part) });
  const move = (index: number, by: number) => { const parts = [...draft.parts], [item] = parts.splice(index, 1); parts.splice(index + by, 0, item!); patch({ parts }); };
  const corner = (part: Part, index: number, key: 'x1' | 'y1' | 'x2' | 'y2', value: number) => {
    const [a, b] = part.points as [Point, Point];
    const next: [Point, Point] = key === 'x1' ? [{ ...a, x: value }, b] : key === 'y1' ? [{ ...a, y: value }, b] : key === 'x2' ? [a, { ...b, x: value }] : [a, { ...b, y: value }];
    update(index, { points: next });
  };
  return <div>
    <p>{t('longreadImageMotion.partsHint')}</p>
    <div className="am-tools" role="group" aria-label={t('longreadImageMotion.tools')}>
      {IMAGE_PART_SHAPES.map((shape) => <button key={shape} type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} aria-pressed={tool === shape} disabled={draft.parts.length >= MAX_IMAGE_PARTS} onClick={() => setTool(tool === shape ? null : shape)}>{t(`longreadImageMotion.shape.${shape}`)}</button>)}
      <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} disabled={draft.parts.length >= MAX_IMAGE_PARTS}
        onClick={() => patch({ parts: [...draft.parts, { id: newId(), shape: 'rect', points: [{ x: 30, y: 30 }, { x: 70, y: 70 }], motion: 'sway', delay: 0 }] })}>{t('longreadImageMotion.addArea')}</button>
    </div>
    <ol className="am-list">
      {draft.parts.map((part, index) => <li key={part.id} className="am-item">
        <strong>{t('longreadImageMotion.area', { n: index + 1 })} · {t(`longreadImageMotion.shape.${part.shape}`)}</strong>
        <label>{t('longreadImageMotion.motion')} <select value={part.motion} onChange={(event) => update(index, { motion: event.target.value as Part['motion'] })}>{IMAGE_PART_MOTIONS.map((value) => <option key={value} value={value}>{t(`longreadImageMotion.partMotion.${value}`)}</option>)}</select></label>
        <NumberField label={t('longreadImageMotion.delay')} value={part.delay} min={0} max={10} step={0.5} onChange={(delay) => update(index, { delay })} />
        {part.shape !== 'free' && <span className="am-corners">
          <NumberField label={t('longreadImageMotion.left')} value={Math.min(part.points[0]!.x, part.points[1]!.x)} min={0} max={100} onChange={(v) => corner(part, index, 'x1', v)} />
          <NumberField label={t('longreadImageMotion.top')} value={Math.min(part.points[0]!.y, part.points[1]!.y)} min={0} max={100} onChange={(v) => corner(part, index, 'y1', v)} />
          <NumberField label={t('longreadImageMotion.right')} value={Math.max(part.points[0]!.x, part.points[1]!.x)} min={0} max={100} onChange={(v) => corner(part, index, 'x2', v)} />
          <NumberField label={t('longreadImageMotion.bottom')} value={Math.max(part.points[0]!.y, part.points[1]!.y)} min={0} max={100} onChange={(v) => corner(part, index, 'y2', v)} />
        </span>}
        <span className="am-row">
          <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} disabled={index === 0} aria-label={t('longreadImageMotion.earlier', { n: index + 1 })} onClick={() => move(index, -1)}>↑</button>
          <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} disabled={index === draft.parts.length - 1} aria-label={t('longreadImageMotion.later', { n: index + 1 })} onClick={() => move(index, 1)}>↓</button>
          <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} onClick={() => patch({ parts: draft.parts.filter((_, i) => i !== index) })}>{t('longreadImageMotion.deleteArea', { n: index + 1 })}</button>
        </span>
      </li>)}
    </ol>
  </div>;
}

function StepsPanel({ draft, patch }: { draft: Motion; patch: (next: Partial<Motion>) => void }) {
  const { t } = useTranslation();
  const [, placing, setTool] = useTool();
  const steps = draft.steps;
  const setStep = (index: number, next: Partial<Motion['steps'][number]>) => patch({ steps: steps.map((s, i) => i === index ? { ...s, ...next } : s) });
  const setCallout = (index: number, next: Partial<Callout>) => patch({ callouts: draft.callouts.map((c, i) => i === index ? { ...c, ...next } : c) });
  const removeStep = (index: number) => {
    const left = steps.filter((_, i) => i !== index), max = Math.max(1, left.length);
    // A callout of a removed step moves to the nearest remaining step.
    patch({ steps: left, callouts: draft.callouts.map((c) => ({ ...c, step: Math.min(c.step > index + 1 ? c.step - 1 : c.step, max) })) });
  };
  return <div>
    <p>{t('longreadImageMotion.stepsHint')}</p>
    <ol className="am-list">
      {steps.map((step, index) => <li key={index} className="am-item">
        <strong>{t('longreadImageMotion.step', { n: index + 1 })}</strong>
        <span className="am-corners">
          <NumberField label={t('longreadImageMotion.scale')} value={step.scale} min={50} max={300} onChange={(scale) => setStep(index, { scale: Math.round(scale) })} />
          <NumberField label={t('longreadImageMotion.moveX')} value={step.x} min={-50} max={50} onChange={(x) => setStep(index, { x: Math.round(x) })} />
          <NumberField label={t('longreadImageMotion.moveY')} value={step.y} min={-50} max={50} onChange={(y) => setStep(index, { y: Math.round(y) })} />
          <NumberField label={t('longreadImageMotion.rotate')} value={step.rotate} min={-45} max={45} onChange={(rotate) => setStep(index, { rotate: Math.round(rotate) })} />
          <NumberField label={t('longreadImageMotion.opacity')} value={step.opacity} min={10} max={100} onChange={(opacity) => setStep(index, { opacity: Math.round(opacity) })} />
        </span>
        <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} onClick={() => removeStep(index)}>{t('longreadImageMotion.deleteStep', { n: index + 1 })}</button>
      </li>)}
    </ol>
    <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} disabled={steps.length >= MAX_IMAGE_STEPS} onClick={() => patch({ steps: [...steps, { scale: steps.length ? 140 : 130, x: 0, y: 0, rotate: 0, opacity: 100 }] })}>{t('longreadImageMotion.addStep')}</button>
    <h3>{t('longreadImageMotion.callouts')}</h3>
    <ol className="am-list">
      {draft.callouts.map((callout, index) => <li key={callout.id} className="am-item">
        <label>{t('longreadImageMotion.calloutKind')} <select value={callout.kind} onChange={(event) => setCallout(index, { kind: event.target.value as Callout['kind'] })}>{IMAGE_CALLOUT_KINDS.map((kind) => <option key={kind} value={kind}>{t(`longreadImageMotion.kind.${kind}`)}</option>)}</select></label>
        <label>{t('longreadImageMotion.calloutText')} <input value={callout.text} maxLength={100} onChange={(event) => setCallout(index, { text: event.target.value })} /></label>
        <label>{t('longreadImageMotion.appearsAt')} <select value={callout.step} onChange={(event) => setCallout(index, { step: Number(event.target.value) })}>{Array.from({ length: Math.max(1, steps.length) }, (_, i) => <option key={i} value={i + 1}>{t('longreadImageMotion.step', { n: i + 1 })}</option>)}</select></label>
        <span className="am-corners">
          <NumberField label={t('longreadImageMotion.left')} value={callout.x} min={0} max={100} onChange={(x) => setCallout(index, { x })} />
          <NumberField label={t('longreadImageMotion.top')} value={callout.y} min={0} max={100} onChange={(y) => setCallout(index, { y })} />
          {callout.kind !== 'marker' && <NumberField label={t('longreadImageMotion.width')} value={callout.w} min={2} max={100} onChange={(w) => setCallout(index, { w })} />}
          {callout.kind !== 'marker' && <NumberField label={t('longreadImageMotion.height')} value={callout.h} min={2} max={100} onChange={(h) => setCallout(index, { h })} />}
        </span>
        <span className="am-row">
          <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} aria-pressed={placing === callout.id} onClick={() => setTool(null, placing === callout.id ? null : callout.id)}>{t('longreadImageMotion.place')}</button>
          <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} onClick={() => patch({ callouts: draft.callouts.filter((_, i) => i !== index) })}>{t('longreadImageMotion.deleteCallout', { n: index + 1 })}</button>
        </span>
      </li>)}
    </ol>
    <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} disabled={draft.callouts.length >= MAX_IMAGE_CALLOUTS || !steps.length}
      onClick={() => patch({ callouts: [...draft.callouts, { id: newId(), kind: 'marker', x: 50, y: 50, w: 20, h: 12, text: '', step: 1 }] })}>{t('longreadImageMotion.addCallout')}</button>
  </div>;
}
