import i18next from 'i18next';

import { offerUndo, UNDONE_EVENT } from './undo.js';

/** Deletions made in one go (several selected rows) are taken back together. */
const UNDO_TOGETHER_MS = 3_000;
let undoBatch: { ids: string[]; at: number } = { ids: [], at: 0 };

/** The server kept the way back of a deletion or an archiving (`x-undo-id`): shows «Отменить». `request` calls the API. */
export function offerServerUndo(response: Response, method: string | undefined, request: (path: string, init: RequestInit) => Promise<unknown>): void {
  const id = response.headers?.get('x-undo-id');
  if (!id) return;
  const now = Date.now();
  undoBatch = { ids: now - undoBatch.at < UNDO_TOGETHER_MS ? [...undoBatch.ids, id] : [id], at: now };
  const { ids } = undoBatch;
  offerUndo(i18next.t(method === 'DELETE' ? 'shell.undo.done' : 'shell.undo.archived'), async () => {
    undoBatch = { ids: [], at: 0 };
    try {
      // Last deleted comes back first.
      for (const entry of [...ids].reverse()) await request(`/undo/${entry}`, { method: 'POST' });
    } finally {
      window.dispatchEvent(new Event(UNDONE_EVENT));
    }
  });
}
