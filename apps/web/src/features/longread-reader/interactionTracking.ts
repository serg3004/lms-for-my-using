import type { LongreadInteractionEvent } from '../../shared/api/longreads.js';
import { createLedger, type Ledger, type LedgerSource } from './interactionLedger.js';
import { blockSelector, watchBlocks } from './interactionViewport.js';
import { readerInteractionEvent } from './readerInteractionEvent.js';

const interactive = new Set(['accordion', 'tabs', 'exercise', 'gallery', 'beforeafter', 'linkpreview', 'video', 'embed', 'audio']);
const flushInterval = 20_000;

/** Presses inside a block and the reports blocks send about themselves. */
function listenToBlocks(node: HTMLElement, ledger: Ledger) {
  const click = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest('button, a, summary, [role="tab"], [data-lr-event]');
    const block = control?.closest(blockSelector);
    if (!control || !block) return;
    const action = control.getAttribute('data-lr-event') as LongreadInteractionEvent | null;
    if (action) ledger.note(block, action);
    else if (interactive.has(block.getAttribute('data-lr-metric-type') ?? '') && !control.closest('[data-reader-mark-toolbar]')) ledger.note(block, 'clicked');
  };
  const onInteraction = (event: Event) => {
    if (!(event.target instanceof Element)) return;
    const block = event.target.closest(blockSelector);
    if (block) ledger.note(block, (event as CustomEvent<LongreadInteractionEvent>).detail);
  };
  node.addEventListener('click', click);
  node.addEventListener(readerInteractionEvent, onInteraction);
  return () => {
    node.removeEventListener('click', click);
    node.removeEventListener(readerInteractionEvent, onInteraction);
  };
}

/** Starts counting on the chapter shown in `node`; `finish` sends what is left even when there is nothing new. */
export function startTracking(node: HTMLElement, source: LedgerSource) {
  const visible = new Set<Element>();
  const ledger = createLedger(source, visible);
  const blocks = watchBlocks(node, ledger, visible);
  const scroll = () => {
    ledger.active();
    blocks.schedule();
  };
  const active = () => ledger.active();
  const onVisibility = () => {
    if (ledger.visibility()) { ledger.active(); blocks.findPosition(); }
    else ledger.flush();
  };
  const unlisten = listenToBlocks(node, ledger);
  window.addEventListener('scroll', scroll, { passive: true });
  window.addEventListener('pointerdown', active, { passive: true });
  window.addEventListener('keydown', active);
  const onPageHide = () => ledger.flush();
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibility);
  const timer = window.setInterval(onPageHide, flushInterval);
  const stop = () => {
    ledger.flush();
    blocks.stop();
    clearInterval(timer);
    unlisten();
    window.removeEventListener('scroll', scroll);
    window.removeEventListener('pointerdown', active);
    window.removeEventListener('keydown', active);
    window.removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibility);
  };
  return { finish: () => ledger.flush(true), stop };
}
