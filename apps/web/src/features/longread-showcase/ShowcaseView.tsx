import { reportReaderInteraction } from '../longread-reader/readerInteractionEvent.js';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { formatCounterValue, type LongreadBeforeAfter, type LongreadCounters, type LongreadGallery, type LongreadStepsImage } from '@lms/shared/longread-visual';
import { RichText, plainText } from '../../shared/RichText.js';
import { motionBlocked } from '../longread-motion/model.js';
import { Picture } from '../longread-visual/Picture.js';
import { parseVisualBlock } from '../longread-visual/model.js';
import './showcase.css';

const wrap = (index: number, total: number) => (index + total) % total;

/** The carousel and the full-screen viewer share the way of moving: arrows of the keyboard, and a swipe of a finger. */
function useSwipe(move: (delta: number) => void) {
  const start = useRef<number | null>(null);
  return {
    onPointerDown: (event: PointerEvent) => { start.current = event.clientX; },
    onPointerUp: (event: PointerEvent) => {
      if (start.current === null) return;
      const distance = event.clientX - start.current; start.current = null;
      if (Math.abs(distance) > 48) move(distance < 0 ? 1 : -1);
    },
  };
}
const arrows = (move: (delta: number) => void) => (event: KeyboardEvent) => {
  if (event.key === 'ArrowRight') { event.preventDefault(); move(1); } else if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1); }
};

function Viewer({ content, index, onIndex, onClose }: { content: LongreadGallery; index: number; onIndex: (index: number) => void; onClose: () => void }) {
  const { t } = useTranslation(); const dialog = useRef<HTMLDialogElement>(null);
  const move = (delta: number) => onIndex(wrap(index + delta, content.items.length));
  const swipe = useSwipe(move); const item = content.items[index]!;
  useEffect(() => { const node = dialog.current; if (node && typeof node.showModal === 'function' && !node.open) node.showModal(); }, []);
  return <dialog ref={dialog} className="sc-viewer" aria-label={t('longreadShowcase.viewer')} onCancel={(event) => { event.preventDefault(); onClose(); }} onKeyDown={arrows(move)} {...swipe}>
    <figure>
      <Picture fileId={item.fileId} alt={item.decorative ? '' : item.alt} className="sc-viewer-img" />
      {item.caption && <figcaption>{item.caption}</figcaption>}
    </figure>
    <div className="sc-nav">
      <button type="button" className="admin-btn admin-btn--secondary" onClick={() => move(-1)}>{t('longreadShowcase.previous')}</button>
      <span role="status" aria-live="polite">{index + 1} / {content.items.length}</span>
      <button type="button" className="admin-btn admin-btn--secondary" onClick={() => move(1)}>{t('longreadShowcase.next')}</button>
      <button type="button" className="admin-btn admin-btn--primary" onClick={onClose} autoFocus>{t('longreadShowcase.close')}</button>
    </div>
  </dialog>;
}

export function GalleryView({ content }: { content: LongreadGallery }) {
  const { t } = useTranslation(); const [current, setCurrent] = useState(0), [open, setOpen] = useState<number | null>(null);
  const total = content.items.length, move = (delta: number) => setCurrent((value) => wrap(value + delta, total)), swipe = useSwipe(move);
  if (content.layout === 'carousel') {
    return <section className="sc-carousel" role="group" aria-roledescription="carousel" aria-label={t('longreadShowcase.gallery')} tabIndex={0} onKeyDown={arrows(move)} {...swipe}>
      <ul className="sc-slides">{content.items.map((item, index) => <li key={item.id} className="sc-slide" data-active={index === current ? '' : undefined} role="group" aria-roledescription="slide" aria-label={`${index + 1} / ${total}`}>
        <figure><Picture fileId={item.fileId} alt={item.decorative ? '' : item.alt} className="lv-img" />{item.caption && <figcaption>{item.caption}</figcaption>}</figure>
      </li>)}</ul>
      <div className="sc-nav lr-no-print">
        <button type="button" className="admin-btn admin-btn--secondary" onClick={() => move(-1)}>{t('longreadShowcase.previous')}</button>
        <span role="status" aria-live="polite">{current + 1} / {total}</span>
        <button type="button" className="admin-btn admin-btn--secondary" onClick={() => move(1)}>{t('longreadShowcase.next')}</button>
      </div>
      <ul className="sc-strip lr-no-print" aria-label={t('longreadShowcase.pictures')}>{content.items.map((item, index) => <li key={item.id}>
        <button type="button" aria-current={index === current ? 'true' : undefined} aria-label={t('longreadShowcase.goTo', { number: index + 1 })} onClick={() => setCurrent(index)}>{index + 1}</button>
      </li>)}</ul>
    </section>;
  }
  return <section className="sc-grid" style={{ '--sc-cols': content.perRow } as React.CSSProperties} aria-label={t('longreadShowcase.gallery')}>
    <ul>{content.items.map((item, index) => <li key={item.id}>
      <button type="button" aria-label={((item.decorative ? '' : item.alt) || item.caption) ? t('longreadShowcase.open', { number: index + 1, total, text: (item.decorative ? '' : item.alt) || item.caption }) : t('longreadShowcase.openPlain', { number: index + 1, total })} onClick={() => setOpen(index)}>
        <Picture fileId={item.fileId} alt={item.decorative ? '' : item.alt} className="lv-img" />
      </button>
      {item.caption && <small>{item.caption}</small>}
    </li>)}</ul>
    {open !== null && <Viewer content={content} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
  </section>;
}

export function BeforeAfterView({ content }: { content: LongreadBeforeAfter }) {
  const { t } = useTranslation(); const [position, setPosition] = useState(content.start);
  const before = content.before.label || t('longreadShowcase.before'), after = content.after.label || t('longreadShowcase.after');
  return <figure className="sc-ba">
    <div className="sc-ba-stage" style={{ '--sc-pos': `${position}%` } as React.CSSProperties}>
      <div className="sc-ba-layer"><Picture fileId={content.before.fileId} alt={content.before.alt} className="lv-img" /></div>
      <div className="sc-ba-layer sc-ba-after"><Picture fileId={content.after.fileId} alt={content.after.alt} className="lv-img" /></div>
      <span className="sc-ba-tag sc-ba-tag--before" aria-hidden="true">{before}</span>
      <span className="sc-ba-tag sc-ba-tag--after" aria-hidden="true">{after}</span>
      <span className="sc-ba-line lr-no-print" aria-hidden="true" />
      <input className="sc-ba-range lr-no-print" type="range" min={0} max={100} step={1} value={position} onChange={(event) => setPosition(Number(event.target.value))}
        aria-label={t('longreadShowcase.slider')} aria-valuetext={t('longreadShowcase.sliderValue', { before, after, percent: position })} />
    </div>
    {plainText(content.caption) && <figcaption><RichText value={content.caption} /></figcaption>}
  </figure>;
}

const DURATION = 1200;
export function CountersView({ content }: { content: LongreadCounters }) {
  const { t, i18n } = useTranslation(); const list = useRef<HTMLUListElement>(null);
  // Without motion (the system asks for less, saved data, the reader paused animations, no observer) the final values are shown at once.
  const [progress, setProgress] = useState(() => (motionBlocked() || typeof IntersectionObserver === 'undefined' ? 1 : 0));
  useEffect(() => {
    const node = list.current; if (!node || progress >= 1) return;
    if (node.closest('[data-lr-paused]')) { setProgress(1); return; }
    let frame = 0; let begun = -1;
    const tick = (now: number) => { if (begun < 0) begun = now; const part = Math.min(1, (now - begun) / DURATION); setProgress(1 - (1 - part) ** 3); if (part < 1) frame = requestAnimationFrame(tick); };
    const watcher = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) { watcher.disconnect(); frame = requestAnimationFrame(tick); } }, { threshold: 0.4 });
    watcher.observe(node);
    return () => { watcher.disconnect(); cancelAnimationFrame(frame); };
  }, [progress >= 1]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const done = () => setProgress(1); window.addEventListener('beforeprint', done); return () => window.removeEventListener('beforeprint', done); }, []);
  const RADIUS = 44, LENGTH = 2 * Math.PI * RADIUS;
  return <ul className="sc-counters" ref={list}>{content.items.map((item) => {
    const whole = item.kind === 'ring' ? Math.max(item.max, 1) : 1, share = item.kind === 'ring' ? item.value / whole : 0;
    const final = formatCounterValue(item, item.value, i18n.language);
    return <li key={item.id} className={`sc-counter sc-counter--${item.kind}`}>
      {item.kind === 'ring' && <svg viewBox="0 0 100 100" aria-hidden="true"><circle className="sc-ring-bg" cx="50" cy="50" r={RADIUS} /><circle className="sc-ring" cx="50" cy="50" r={RADIUS} strokeDasharray={LENGTH} strokeDashoffset={LENGTH * (1 - share * progress)} /></svg>}
      <span className="sc-value" aria-hidden="true">{formatCounterValue(item, item.value * progress, i18n.language)}</span>
      <span className="ui-visually-hidden">{item.kind === 'ring' ? t('longreadShowcase.ringValue', { value: final, max: item.max }) : final}</span>
      <span className="sc-label">{item.label}</span>
    </li>;
  })}</ul>;
}

function useNarrow() {
  const [narrow, setNarrow] = useState(() => { try { return window.matchMedia('(max-width: 720px)').matches; } catch { return false; } });
  useEffect(() => {
    let query: MediaQueryList; try { query = window.matchMedia('(max-width: 720px)'); } catch { return; }
    const change = () => setNarrow(query.matches); change(); query.addEventListener?.('change', change);
    return () => query.removeEventListener?.('change', change);
  }, []);
  return narrow;
}

export function StepsImageView({ content }: { content: LongreadStepsImage }) {
  const { t } = useTranslation(); const narrow = useNarrow(); const [active, setActive] = useState(0); const nodes = useRef<(HTMLLIElement | null)[]>([]); const id = useId();
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const watcher = new IntersectionObserver((entries) => { for (const entry of entries) if (entry.isIntersecting) {
      if (!narrow) setActive(Number((entry.target as HTMLElement).dataset.index));
      reportReaderInteraction(entry.target, 'step');
    } }, { rootMargin: '-35% 0px -55% 0px' });
    nodes.current.forEach((node) => node && watcher.observe(node));
    return () => watcher.disconnect();
  }, [narrow, content.steps.length]);
  // A step without its own picture keeps the picture of the step before it.
  const shown = useCallback(() => { for (let index = active; index >= 0; index -= 1) if (content.steps[index]?.fileId) return content.steps[index]!; return null; }, [active, content.steps])();
  return <section className={`sc-steps sc-steps--${content.side}`} aria-labelledby={`${id}-label`}>
    <span id={`${id}-label`} className="ui-visually-hidden">{t('longreadShowcase.steps')}</span>
    <ol className="sc-steps-list">{content.steps.map((step, index) => <li key={step.id} ref={(node) => { nodes.current[index] = node; }} data-index={index} tabIndex={0} aria-current={!narrow && index === active ? 'step' : undefined}
      className={!narrow && index === active ? 'sc-step sc-step--active' : 'sc-step'} onFocus={() => setActive(index)} onClick={() => setActive(index)}>
      {narrow && step.fileId && <Picture fileId={step.fileId} alt={step.decorative ? '' : step.alt} className="lv-img" />}
      <h3>{step.title}</h3>{plainText(step.text) && <RichText value={step.text} />}
    </li>)}</ol>
    {!narrow && shown && <div className="sc-steps-pane"><Picture key={shown.id} fileId={shown.fileId} alt={shown.decorative ? '' : shown.alt} className="lv-img" /></div>}
  </section>;
}

/** The four showing blocks of PR 594 in one lazily loaded chunk; null content is what did not pass the strict rules. */
export default function ShowcaseView({ type, content }: { type: 'gallery' | 'beforeafter' | 'counters' | 'stepsimage'; content: unknown }) {
  const { t } = useTranslation(); const unsupported = <p role="note">{t('longreadReader.unsupported')}</p>;
  if (type === 'gallery') { const value = parseVisualBlock(type, content); return value ? <GalleryView content={value} /> : unsupported; }
  if (type === 'beforeafter') { const value = parseVisualBlock(type, content); return value ? <BeforeAfterView content={value} /> : unsupported; }
  if (type === 'counters') { const value = parseVisualBlock(type, content); return value ? <CountersView content={value} /> : unsupported; }
  const value = parseVisualBlock('stepsimage', content); return value ? <StepsImageView content={value} /> : unsupported;
}
