import type { ChecklistInstanceSummary, ChecklistItemResultSummary } from '../api/types.js';
import type { OutboxOp } from './outbox.js';

/** The photo of a criterion that is still on the device. */
export const DEVICE_PHOTO = 'device';

type Item = { id: string; answerKind?: string | null; numberMin?: number | null; numberMax?: number | null };

const blank = (instanceId: string, itemId: string): ChecklistItemResultSummary => ({
  id: `device-${itemId}`, instanceId, itemId, checked: false, scaleLevel: null, photoUrl: null, comment: null, answerState: 'unanswered',
} as unknown as ChecklistItemResultSummary);

/** What the server will make of an operation, as far as the screen needs it. */
function patchOf(op: OutboxOp, item: Item | undefined): Record<string, unknown> {
  const input = op.input ?? {};
  if (op.kind === 'clear') return { checked: false, scaleLevel: null, numberValue: null, answerState: 'unanswered' };
  if (op.kind === 'skip') return { ...input, checked: false, scaleLevel: null, numberValue: null, answerState: 'skipped' };
  if (op.kind === 'photo') return { photoUrl: DEVICE_PHOTO };
  if (op.kind === 'removePhoto') return { photoUrl: null };
  if (typeof input.numberValue === 'number') {
    const value = input.numberValue;
    const within = (item?.numberMin == null || value >= item.numberMin) && (item?.numberMax == null || value <= item.numberMax);
    return { ...input, checked: within, answerState: 'answered' };
  }
  const answered = input.checked !== undefined || input.scaleLevel !== undefined;
  return answered ? { ...input, answerState: 'answered' } : { ...input };
}

/** The check as it will look once the queue has been sent. */
export function applyOps(instance: ChecklistInstanceSummary, ops: OutboxOp[]): ChecklistInstanceSummary {
  const mine = ops.filter((op) => op.instanceId === instance.id);
  if (mine.length === 0) return instance;
  const items = (instance.checklist?.items ?? []) as Item[];
  let results = instance.results ?? [];
  let extra: Record<string, unknown> = {};
  for (const op of mine) {
    if (op.kind === 'sign') {
      extra = { signature: op.input?.signature, signerName: op.input?.signerName, signedAt: new Date().toISOString() };
      continue;
    }
    const current = results.find((result) => result.itemId === op.itemId) ?? blank(instance.id, op.itemId);
    const next = { ...current, ...patchOf(op, items.find((item) => item.id === op.itemId)) } as ChecklistItemResultSummary;
    results = [...results.filter((result) => result.itemId !== op.itemId), next];
  }
  return { ...instance, ...extra, results, status: instance.status === 'assigned' ? 'in_progress' : instance.status };
}
