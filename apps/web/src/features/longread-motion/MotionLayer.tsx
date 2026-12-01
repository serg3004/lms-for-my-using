import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { LongreadMotion } from '@lms/shared/longread-theme';
import { motionBlocked, PAUSE_KEY } from './model.js';
import './motion.css';

/** The nearest scrolling ancestor (the device frame of the preview scrolls inside itself), or the window. */
function scrollPort(element: HTMLElement): { top: number; height: number; target: HTMLElement | Window } {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) { const box = node.getBoundingClientRect(); return { top: box.top, height: node.clientHeight, target: node }; }
  }
  return { top: 0, height: window.innerHeight, target: window };
}
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** Height of an app bar pinned to the top of the window (the sticky bar and title must sit below it); 0 when the reading area starts below the top of the window (the scrolling frame of the preview). */
function pinnedTop(section: HTMLElement, port: { top: number }): number {
  if (port.top > 1) return 0;
  for (const hit of document.elementsFromPoint?.(window.innerWidth / 2, 1) ?? []) {
    if (section.contains(hit) || hit === document.body || hit === document.documentElement) continue;
    for (let node: Element | null = hit; node && node !== document.body; node = node.parentElement) {
      const position = getComputedStyle(node).position;
      if (position === 'fixed' || position === 'sticky') return Math.round(node.getBoundingClientRect().bottom);
    }
  }
  return 0;
}
const readPaused = () => { try { return sessionStorage.getItem(PAUSE_KEY) === '1'; } catch { return false; } };

/**
 * PR 588: all the moving parts of a reader, loaded only when an author turned animations on (so other readers do not pay for them).
 * The blocks carry plain `data-lr-*` attributes and stay readable without this code; here they are hidden only while below the fold
 * and shown by an IntersectionObserver. Only `opacity` and `transform` change.
 */
export default function MotionLayer({ root, motion, chapter }: { root: RefObject<HTMLElement | null>; motion: LongreadMotion | null; chapter: string }) {
  const { t } = useTranslation();
  const bar = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(readPaused), [moving, setMoving] = useState(false);
  useEffect(() => { root.current?.toggleAttribute('data-lr-paused', paused); }, [paused, root]);
  useEffect(() => {
    const section = root.current;
    if (!section) return;
    const still = motionBlocked() || paused;
    const effects = [...section.querySelectorAll<HTMLElement>('[data-lr-effect]')];
    const shifted = still || !motion?.enabled || !motion.parallax ? [] : [...section.querySelectorAll<HTMLElement>('[data-lr-parallax]')];
    setMoving(!still && (effects.length > 0 || shifted.length > 0));
    let observer: IntersectionObserver | undefined;
    if (!still && effects.length && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        (entry.target as HTMLElement).dataset.lrState = 'shown'; observer?.unobserve(entry.target);
      }), { threshold: 0.1 });
      for (const element of effects) {
        const port = scrollPort(element);
        if (element.getBoundingClientRect().top - port.top < port.height) continue;
        element.dataset.lrState = 'hidden'; observer.observe(element);
      }
    }
    const article = section.querySelector<HTMLElement>('.lr-print-article');
    let frame = 0;
    const update = () => {
      frame = 0;
      if (article && motion?.enabled && (motion.progressBar || motion.stickyTitle)) section.style.setProperty('--lr-sticky-top', `${pinnedTop(section, scrollPort(article))}px`);
      if (motion?.enabled && motion.progressBar && bar.current && article) {
        const port = scrollPort(article), box = article.getBoundingClientRect();
        const ratio = box.height <= port.height ? 1 : clamp((port.top - box.top) / (box.height - port.height), 0, 1);
        bar.current.style.setProperty('--lr-progress', String(ratio));
      }
      for (const element of shifted) {
        const port = scrollPort(element), box = element.getBoundingClientRect();
        element.style.setProperty('--lr-shift', `${clamp((port.top + port.height / 2 - (box.top + box.height / 2)) * 0.08, -24, 24)}px`);
      }
    };
    const request = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', request, { capture: true, passive: true });
    window.addEventListener('resize', request);
    return () => {
      observer?.disconnect(); cancelAnimationFrame(frame);
      window.removeEventListener('scroll', request, { capture: true }); window.removeEventListener('resize', request);
      section.style.removeProperty('--lr-sticky-top');
      for (const element of effects) delete element.dataset.lrState;
      for (const element of shifted) element.style.removeProperty('--lr-shift');
    };
  }, [root, motion, chapter, paused]);
  return <>
    {motion?.enabled && motion.progressBar && <div className="lr-motion-bar lr-no-print" aria-hidden="true"><div ref={bar} /></div>}
    {(moving || paused) && <p className="lr-motion-pause lr-no-print">
      <button type="button" className="admin-btn admin-btn--secondary" aria-pressed={paused}
        onClick={() => setPaused((value) => { try { sessionStorage.setItem(PAUSE_KEY, value ? '0' : '1'); } catch { /* the choice just is not remembered */ } return !value; })}>
        {t(paused ? 'longreadMotion.resume' : 'longreadMotion.pause')}
      </button>
    </p>}
  </>;
}
