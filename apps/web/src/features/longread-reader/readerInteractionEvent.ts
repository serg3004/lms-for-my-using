import type { LongreadInteractionEvent } from '../../shared/api/longreads.js';

export const readerInteractionEvent = 'longread-reader-interaction';

export function reportReaderInteraction(node: Element | null, event: LongreadInteractionEvent) {
  node?.dispatchEvent(new CustomEvent(readerInteractionEvent, { bubbles: true, detail: event }));
}
