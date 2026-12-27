// Stage 28.1: «Deleted — Undo» toast at the bottom. A page offers an undo only for an action the server can really take back
// (an item moved to the trash, an archived position): the toast then calls that restore request.

/** Fired after the server put a deletion back: the open page reads its data again. */
export const UNDONE_EVENT = 'lms:undone';

export type UndoOffer = { id: number; message: string; undo: () => Promise<unknown> };

let current: UndoOffer | null = null;
let counter = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function offerUndo(message: string, undo: () => Promise<unknown>): void {
  counter += 1;
  current = { id: counter, message, undo };
  emit();
}

export function dismissUndo(id?: number): void {
  if (current && (id === undefined || current.id === id)) {
    current = null;
    emit();
  }
}

export function subscribeUndo(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function currentUndo(): UndoOffer | null {
  return current;
}
