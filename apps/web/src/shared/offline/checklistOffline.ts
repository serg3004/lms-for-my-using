import i18next from 'i18next';

import { clearChecklistItemAnswer, finishChecklistInstance, getChecklistInstance, getChecklistItemPhotoBlob, listInstancesForChecklist, listMyChecklistInstances, removeChecklistItemPhoto, skipChecklistItem, submitChecklistItemResult, uploadChecklistItemPhoto } from '../api/checklists.js';
import { signChecklistInstance, type ChecklistSignatureInput } from '../api/checklistSignature.js';
import type { ChecklistInstanceSummary } from '../api/types.js';
import { ApiClientError } from '../apiClient.js';
import { applyOps } from './applyOps.js';
import { dropPhoto, keepPhoto, readPhoto } from './photoStore.js';
import { ownOps, pendingFor, readState, remember, setRejected, writeState, type OutboxOp } from './outbox.js';

/**
 * Plan 28.11 (10): the checklist operations that keep working without a network. With a network they are the plain calls of
 * the API. Without it the answer is kept on the device, the screen shows it at once, and it is sent by itself later, in order.
 */
export function isNoNetwork(error: unknown) {
  return error instanceof TypeError || (error instanceof ApiClientError && [0, 408, 502, 503, 504].includes(error.status));
}

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const overlaid = (instanceId: string) => {
  const known = readState().instances[instanceId];
  return known ? applyOps(known, ownOps()) : null;
};
const unsent = () => new ApiClientError(i18next.t('checklists.offline.finishLater'), 0);

type Operation = Pick<OutboxOp, 'instanceId' | 'itemId' | 'kind' | 'input'>;

function send(op: OutboxOp, photo: File | null): Promise<unknown> {
  const input = op.input ?? {};
  if (op.kind === 'answer') return submitChecklistItemResult(op.instanceId, op.itemId, input);
  if (op.kind === 'skip') return skipChecklistItem(op.instanceId, op.itemId, input);
  if (op.kind === 'clear') return clearChecklistItemAnswer(op.instanceId, op.itemId);
  if (op.kind === 'sign') return signChecklistInstance(op.instanceId, input as ChecklistSignatureInput);
  if (op.kind === 'removePhoto') return removeChecklistItemPhoto(op.instanceId, op.itemId);
  // A photo the device lost cannot be sent: the operation is passed over.
  return photo ? uploadChecklistItemPhoto(op.instanceId, op.itemId, photo) : Promise.resolve(null);
}

let flushing: Promise<void> | null = null;

async function sendQueue() {
  for (;;) {
    const op = ownOps()[0];
    if (!op) return;
    try {
      remember(await send(op, op.photoKey ? await readPhoto(op.photoKey) : null));
    } catch (error) {
      if (isNoNetwork(error)) return;
      // The server said no (the check is finished or was handed over): the rest of the queue still goes.
      setRejected(error instanceof Error ? error.message : String(error));
    }
    writeState({ ops: readState().ops.filter((entry) => entry.id !== op.id) });
    if (op.photoKey) await dropPhoto(op.photoKey);
  }
}

/** Sends what waits, one by one and in order; safe to call at any moment. */
export function flushOutbox() {
  flushing ??= sendQueue().finally(() => { flushing = null; });
  return flushing;
}

/** Adds an operation; a newer photo, signature or answer of the same place takes the older one's turn. */
async function enqueue(operation: Operation, photo?: File) {
  const owner = readState().owner;
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const samePlace = (op: OutboxOp) => op.owner === owner && op.instanceId === operation.instanceId && op.itemId === operation.itemId;
  const ops = readState().ops;
  const replaced = ops.filter((op) => samePlace(op) && (
    (operation.kind === 'photo' || operation.kind === 'removePhoto') ? op.kind === 'photo' || op.kind === 'removePhoto' : operation.kind === 'sign' && op.kind === 'sign'
  ));
  const last = ops.filter(samePlace).at(-1);
  const merged = operation.kind === 'answer' && last?.kind === 'answer' ? last : null;
  const next: OutboxOp = { ...operation, id, owner, ...(merged ? { input: { ...merged.input, ...operation.input } } : {}), ...(photo ? { photoKey: id } : {}) };
  if (photo) await keepPhoto(id, photo);
  writeState({ ops: [...readState().ops.filter((op) => op !== merged && !replaced.includes(op)), next] });
  for (const op of replaced) if (op.photoKey) await dropPhoto(op.photoKey);
}

async function write(operation: Operation, direct: () => Promise<unknown>, photo?: File): Promise<ChecklistInstanceSummary> {
  if (pendingFor(operation.instanceId).length === 0 && !offline()) {
    try {
      const saved = await direct();
      remember(saved);
      return saved as ChecklistInstanceSummary;
    } catch (error) {
      if (!isNoNetwork(error) || !overlaid(operation.instanceId)) throw error;
    }
  }
  if (!overlaid(operation.instanceId)) throw new ApiClientError(i18next.t('checklists.offline.notKept'), 0);
  await enqueue(operation, photo);
  if (!offline()) await flushOutbox();
  return overlaid(operation.instanceId)!;
}

type AnswerInput = Parameters<typeof submitChecklistItemResult>[2];
export const answerItem = (instanceId: string, itemId: string, input: AnswerInput) =>
  write({ instanceId, itemId, kind: 'answer', input }, () => submitChecklistItemResult(instanceId, itemId, input));
export const clearAnswer = (instanceId: string, itemId: string) =>
  write({ instanceId, itemId, kind: 'clear' }, () => clearChecklistItemAnswer(instanceId, itemId));
export const skipItem = (instanceId: string, itemId: string, input: { comment?: string } = {}) =>
  write({ instanceId, itemId, kind: 'skip', input }, () => skipChecklistItem(instanceId, itemId, input));
export const signCheck = (instanceId: string, input: ChecklistSignatureInput) =>
  write({ instanceId, itemId: '', kind: 'sign', input }, () => signChecklistInstance(instanceId, input));
export const attachPhoto = (instanceId: string, itemId: string, file: File, direct: () => Promise<unknown> = () => uploadChecklistItemPhoto(instanceId, itemId, file)) =>
  write({ instanceId, itemId, kind: 'photo' }, direct, file);
export const removePhoto = (instanceId: string, itemId: string) =>
  write({ instanceId, itemId, kind: 'removePhoto' }, () => removeChecklistItemPhoto(instanceId, itemId));

export async function photoBlob(instanceId: string, itemId: string): Promise<Blob> {
  const held = pendingFor(instanceId).filter((op) => op.itemId === itemId && op.photoKey).at(-1);
  const file = held?.photoKey ? await readPhoto(held.photoKey) : null;
  return file ?? getChecklistItemPhotoBlob(instanceId, itemId);
}

/** Finishing is counted by the server, so everything has to reach it first. */
export async function requireSynced(instanceId?: string) {
  await flushOutbox();
  if (instanceId ? pendingFor(instanceId).length > 0 : ownOps().length > 0) throw unsent();
}

export async function finishCheck(instanceId: string) {
  await requireSynced(instanceId);
  const done = await finishChecklistInstance(instanceId);
  remember(done);
  return done;
}

export async function readInstance(instanceId: string): Promise<ChecklistInstanceSummary> {
  try {
    const fresh = await getChecklistInstance(instanceId);
    remember(fresh);
    return fresh ? applyOps(fresh, ownOps()) : fresh;
  } catch (error) {
    const kept = isNoNetwork(error) ? overlaid(instanceId) : null;
    if (kept) return kept;
    throw error;
  }
}

async function readList(key: string, fetch: () => Promise<ChecklistInstanceSummary[]>) {
  try {
    const fresh = await fetch();
    if (!Array.isArray(fresh)) return fresh;
    fresh.forEach(remember);
    writeState({ lists: { ...readState().lists, [key]: fresh.map((instance) => instance.id) } });
    return fresh.map((instance) => applyOps(instance, ownOps()));
  } catch (error) {
    const kept = isNoNetwork(error) ? readState().lists[key]?.flatMap((id) => overlaid(id) ?? []) : undefined;
    if (kept && kept.length > 0) return kept;
    throw error;
  }
}

export const readMyInstances = () => readList('mine', () => listMyChecklistInstances());
export const readSheetInstances = (checklistId: string) => readList(`sheet:${checklistId}`, () => listInstancesForChecklist(checklistId));
