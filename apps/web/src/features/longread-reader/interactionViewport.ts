import type { Ledger } from './interactionLedger.js';

export const blockSelector = '[data-lr-metric-block]';

/** The block nearest to the middle of the screen; of two at the same distance the inner one. */
function middleBlock(visible: Set<Element>) {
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
  return closest;
}

/** Follows which blocks of the chapter are on the screen, including blocks that appear later. */
export function watchBlocks(node: HTMLElement, ledger: Ledger, visible: Set<Element>) {
  const observed = new Set<Element>();
  let frame = 0;

  const findPosition = () => {
    frame = 0;
    const closest = middleBlock(visible);
    if (closest) ledger.note(closest, 'opened');
  };
  const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
    ledger.trackTime(performance.now());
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

  return {
    findPosition,
    /** Looks for the block in the middle once the frame is drawn. */
    schedule: () => { if (!frame) frame = requestAnimationFrame(findPosition); },
    stop: () => {
      observer?.disconnect();
      mutation?.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
