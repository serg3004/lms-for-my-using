import { recordLongreadInteractions, type LongreadInteraction, type LongreadInteractionEvent } from '../../shared/api/longreads.js';

const idleLimit = 60_000;

/** One reading of one published version: its batches are sent in the order they were made. */
export type InteractionSession = { key: string; token: string; sequence: number; send: Promise<unknown> };

export type LedgerSource = {
  lessonId: string; version: number; chapter: Parameters<typeof recordLongreadInteractions>[1]['chapter'];
  language: Parameters<typeof recordLongreadInteractions>[1]['language']; session: InteractionSession;
};

/** Counts reading time and what was done, and sends it in batches. `visible` holds the blocks on the screen now. */
export function createLedger({ lessonId, version, chapter, language, session }: LedgerSource, visible: Set<Element>) {
  const events = new Map<string, LongreadInteraction>();
  const opened = new Set<string>();
  let lastBlock: string | null = null, sentBlock: string | null = null;
  let lastMove = performance.now(), lastClock = lastMove, elapsed = 0;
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
    const batch = { version, chapter, language, token: session.token, sequence: ++session.sequence, seconds, lastBlock, events: [...events.values()] };
    events.clear();
    // Keep chapter changes and page visibility updates in their observed order.
    session.send = session.send.then(() => recordLongreadInteractions(lessonId, batch)).catch(() => undefined);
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

  /** The person moved, typed or scrolled: the idle minute starts again. */
  function active() {
    const now = performance.now();
    trackTime(now);
    lastMove = now;
  }

  /** The page was hidden or shown; answers whether it is shown now. */
  function visibility() {
    trackTime(performance.now());
    shown = document.visibilityState === 'visible';
    return shown;
  }

  return { trackTime, flush, note, active, visibility };
}

export type Ledger = ReturnType<typeof createLedger>;
