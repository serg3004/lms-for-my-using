import type { ChecklistInstanceSummary } from '../api/types.js';

/** Plan 28.11 (10): what was answered without a network, and the last seen state of the checks, kept on the device. */
export type OutboxOp = {
  id: string;
  owner: string;
  instanceId: string;
  itemId: string;
  kind: 'answer' | 'skip' | 'clear' | 'photo' | 'removePhoto' | 'sign';
  input?: Record<string, unknown>;
  photoKey?: string;
};

type State = { owner: string; ops: OutboxOp[]; instances: Record<string, ChecklistInstanceSummary>; lists: Record<string, string[]> };

const KEY = 'lms.checklist-outbox.v1';
const KEPT_CHECKS = 30;
const empty = (): State => ({ owner: '', ops: [], instances: {}, lists: {} });
const listeners = new Set<() => void>();
let rejected: string | null = null;
let state: State | null = null;

export function readState(): State {
  if (state) return state;
  try {
    state = { ...empty(), ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<State>) };
  } catch {
    state = empty();
  }
  return state;
}

export function writeState(patch: Partial<State>) {
  state = { ...readState(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // A full or closed storage: the queue still lives in this tab until it is sent.
  }
  listeners.forEach((listener) => listener());
}

export function resetOutbox() {
  state = null;
  rejected = null;
  try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}

/** Another person signed in on the device: the copies of checks are dropped, the unsent answers wait for their author. */
export function setOutboxOwner(owner: string) {
  if (readState().owner !== owner) writeState({ owner, instances: {}, lists: {} });
}

/** Nobody is signed in: the copies of checks go at once, the unsent answers still wait for their author. */
export function dropOutboxCopies() {
  const { owner, instances, lists } = readState();
  if (owner || Object.keys(instances).length || Object.keys(lists).length) writeState({ owner: '', instances: {}, lists: {} });
}

export const ownOps = () => readState().ops.filter((op) => op.owner === readState().owner);
export const pendingFor = (instanceId: string) => ownOps().filter((op) => op.instanceId === instanceId);

export function remember(value: unknown) {
  const instance = value as Partial<ChecklistInstanceSummary> | null | undefined;
  if (!instance?.id || !instance.status) return;
  const known = readState().instances;
  const rest = Object.entries(known).filter(([id]) => id !== instance.id);
  const merged = { ...known[instance.id], ...instance } as ChecklistInstanceSummary;
  // Only the checks still being filled are worth keeping; those with unsent answers are kept in any case.
  const open = merged.status === 'assigned' || merged.status === 'in_progress';
  const kept = rest.slice(Math.max(0, rest.length - KEPT_CHECKS + 1));
  writeState({ instances: Object.fromEntries(open || pendingFor(merged.id).length > 0 ? [...kept, [merged.id, merged]] : kept) });
}

export const subscribeOutbox = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const rejectedMessage = () => rejected;
export function setRejected(message: string | null) {
  rejected = message;
  listeners.forEach((listener) => listener());
}
