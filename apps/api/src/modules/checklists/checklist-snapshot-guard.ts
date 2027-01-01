import type { ChecklistSnapshotItem } from './checklist-runtime-types.js';
import type { ChecklistTemplateSnapshot } from './checklist-selects.js';

/** Whether a stored assignment snapshot still has the shape the code reads. */
type Stored = Record<string, unknown>;

const isRecord = (value: unknown): value is Stored => Boolean(value) && typeof value === 'object';

function hasTypes(value: Stored, types: Record<string, 'string' | 'number' | 'boolean'>) {
  return Object.entries(types).every(([field, type]) => typeof value[field] === type);
}

function isSnapshotItem(item: unknown): item is ChecklistSnapshotItem {
  return isRecord(item) && hasTypes(item, {
    id: 'string', checklistId: 'string', order: 'number', text: 'string', points: 'number', isRequired: 'boolean', photoRequired: 'boolean',
  });
}

export function isSnapshotChecklist(checklist: unknown): checklist is ChecklistTemplateSnapshot['checklist'] {
  if (!isRecord(checklist) || Array.isArray(checklist)) return false;
  const types = {
    id: 'string', organizationId: 'string', title: 'string', status: 'string', scoringMode: 'string', passThreshold: 'number', requiresReview: 'boolean',
  } as const;
  return hasTypes(checklist, types)
    && (checklist.description === null || typeof checklist.description === 'string')
    && (checklist.scaleLevels === null || Array.isArray(checklist.scaleLevels))
    && Array.isArray(checklist.items)
    && checklist.items.every(isSnapshotItem);
}
