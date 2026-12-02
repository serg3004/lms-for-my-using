import { useEffect, useRef, type RefObject } from 'react';

import { recordLongreadInteractions, type LongreadInteraction, type LongreadInteractionEvent, type LongreadReaderDocument } from '../../shared/api/longreads.js';
import { readerInteractionEvent } from './readerInteractionEvent.js';

const blockSelector = '[data-lr-metric-block]';
const interactive = new Set(['accordion', 'tabs', 'exercise', 'gallery', 'beforeafter', 'linkpreview', 'video', 'embed', 'audio']);
const idleLimit = 60_000;
const flushInterval = 20_000;

export function useReaderInteractions(article: RefObject<HTMLElement | null>, data: LongreadReaderDocument) {
  const session = useRef<{ key: string; token: string; sequence: number; send: Promise<unknown> } | null>(null);
  const finalize = useRef<(() => void) | null>(null);
  const { lessonId, version, feedbackEnabled } = data;
  const chapter = data.navigation.chapter, language = data.language?.requested;
  useEffect(() => {
    const node = article.current;
    if (!node || !feedbackEnabled || version === null || !globalThis.crypto?.randomUUID) return;
    const key = `${lessonId}:${version}`;
    const current = session.current?.key === key ? session.current : { key, token: crypto.randomUUID(), sequence: 0, send: Promise.resolve() };
    session.current = current;
    const events = new Map<string, LongreadInteraction>();
    const opened = new Set<string>();
    const observed = new Set<Element>();
    const visible = new Set<Element>();
    let lastBlock: string | null = null, sentBlock: string | null = null;
    let lastMove = performance.now(), lastClock = lastMove, elapsed = 0, frame = 0;
    let shown = document.visibilityState === 'visible';

    function trackTime(now: number) {
      if (shown && visible.size) elapsed += Math.max(0, Math.min(now, lastMove + idleLimit) - lastClock);
      lastClock = now;
    }

    function flush(force = false) {
      trackTime(performance.now());
      const seconds = Math.min(60, Math.floor(elapsed / 1000));
      if (!force && !seconds && !events.size && lastBlock === sentBlock) return;
      sentBlock = lastBlock;
      elapsed %= 1000;
      const batch = {
        version: version!, chapter, language, token: current.token, sequence: ++current.sequence,
        seconds, lastBlock, events: [...events.values()],
      };
      events.clear();
      // Keep chapter changes and page visibility updates in their observed order.
      current.send = current.send.then(() => recordLongreadInteractions(lessonId, batch)).catch(() => undefined);
    }

    function note(block: Element, event: LongreadInteractionEvent) {
      const id = block.getAttribute('data-lr-metric-block');
      if (!id || !shown) return;
      lastBlock = id;
      if (event === 'opened') {
        if (opened.has(id)) return;
        opened.add(id);
      }
      if (events.size >= 100) flush();
      const eventKey = `${id}:${event}`;
      events.set(eventKey, { blockId: id, event, count: Math.min(100, (events.get(eventKey)?.count ?? 0) + 1) });
    }

    const findPosition = () => {
      frame = 0;
      const middle = window.innerHeight * 0.45;
      let closest: Element | undefined, distance = Infinity;
      for (const block of visible) {
        const rect = block.getBoundingClientRect();
        if (!rect.height || rect.bottom <= 0 || rect.top >= window.innerHeight) continue;
        const offset = Math.max(rect.top - middle, middle - rect.bottom, 0);
        if (offset < distance || (offset === distance && closest?.contains(block))) {
          closest = block;
          distance = offset;
        }
      }
      if (closest) note(closest, 'opened');
    };
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
      trackTime(performance.now());
      for (const entry of entries) {
        if (!observed.has(entry.target)) continue;
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      findPosition();
    });
    const observeBlocks = () => {
      const blocks = new Set<Element>(node.querySelectorAll(blockSelector));
      for (const block of observed) {
        if (blocks.has(block)) continue;
        observer?.unobserve(block);
        observed.delete(block);
        visible.delete(block);
      }
      for (const block of blocks) {
        if (observed.has(block)) continue;
        observed.add(block);
        observer?.observe(block);
      }
    };
    const mutation = observer ? new MutationObserver((changes) => {
      if (changes.some(({ addedNodes, removedNodes }) => [...addedNodes, ...removedNodes].some((node) =>
        node instanceof Element && (node.matches(blockSelector) || node.querySelector(blockSelector))))) observeBlocks();
    }) : null;
    mutation?.observe(node, { childList: true, subtree: true });
    observeBlocks();

    const active = () => {
      const now = performance.now();
      trackTime(now);
      lastMove = now;
    };
    const scroll = () => {
      active();
      if (!frame) frame = requestAnimationFrame(findPosition);
    };
    const onVisibility = () => {
      trackTime(performance.now());
      shown = document.visibilityState === 'visible';
      if (shown) { active(); findPosition(); }
      else flush();
    };
    const click = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const control = event.target.closest('button, a, summary, [role="tab"], [data-lr-event]');
      const block = control?.closest(blockSelector);
      if (!control || !block) return;
      const action = control.getAttribute('data-lr-event') as LongreadInteractionEvent | null;
      if (action) note(block, action);
      else if (interactive.has(block.getAttribute('data-lr-metric-type') ?? '') && !control.closest('[data-reader-mark-toolbar]')) note(block, 'clicked');
    };
    const onInteraction = (event: Event) => {
      if (!(event.target instanceof Element)) return;
      const block = event.target.closest(blockSelector);
      if (block) note(block, (event as CustomEvent<LongreadInteractionEvent>).detail);
    };
    node.addEventListener('click', click);
    node.addEventListener(readerInteractionEvent, onInteraction);
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('pointerdown', active, { passive: true });
    window.addEventListener('keydown', active);
    const onPageHide = () => flush();
    const finish = () => flush(true);
    finalize.current = finish;
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(onPageHide, flushInterval);
    return () => {
      flush();
      observer?.disconnect();
      mutation?.disconnect();
      clearInterval(timer);
      cancelAnimationFrame(frame);
      node.removeEventListener('click', click);
      node.removeEventListener(readerInteractionEvent, onInteraction);
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('pointerdown', active);
      window.removeEventListener('keydown', active);
      window.removeEventListener('pagehide', onPageHide);
      if (finalize.current === finish) finalize.current = null;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [article, chapter, feedbackEnabled, language, lessonId, version]);
  useEffect(() => {
    if (data.completion?.completed) finalize.current?.();
  }, [data.completion?.completed]);
}
