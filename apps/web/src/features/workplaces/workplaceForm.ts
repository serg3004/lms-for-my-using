import type { TFunction } from 'i18next';

import type { Workplace, WorkplaceInput, WorkplaceKind } from '../../shared/api/workplaces.js';

/** What the window of a code holds while a person fills it in. */
export type WorkplaceDraft = {
  name: string;
  /** null = not chosen yet: a new code starts in the first department, as the reference does. */
  departmentId: string | null;
  kind: WorkplaceKind;
  targetId: string;
  latitude: string;
  longitude: string;
  mapOnly: boolean;
};

export type DraftProblem = 'name' | 'target' | 'point' | 'mapOnly';

export function draftOf(workplace: Workplace | null): WorkplaceDraft {
  if (!workplace) return { name: '', departmentId: null, kind: 'checklist', targetId: '', latitude: '', longitude: '', mapOnly: false };
  return {
    name: workplace.name,
    departmentId: workplace.departmentId ?? '',
    kind: workplace.kind,
    targetId: workplace.targetId,
    latitude: workplace.latitude === null ? '' : String(workplace.latitude),
    longitude: workplace.longitude === null ? '' : String(workplace.longitude),
    mapOnly: workplace.mapOnly,
  };
}

/** Reads a coordinate typed by a person; an empty box is «none», anything else must be a number inside its range. */
function readCoordinate(text: string, limit: number): { value: number | null; ok: boolean } {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return { value: null, ok: true };
  const value = Number(trimmed);
  return Number.isFinite(value) && Math.abs(value) <= limit ? { value, ok: true } : { value: null, ok: false };
}

/** What is to be saved, or what is wrong with it. `departmentId` and `targetId` are the ones the window shows. */
export function readDraft(draft: WorkplaceDraft): { problem: DraftProblem } | { input: WorkplaceInput } {
  const latitude = readCoordinate(draft.latitude, 90);
  const longitude = readCoordinate(draft.longitude, 180);
  const name = draft.name.trim();
  if (name === '') return { problem: 'name' };
  if (draft.targetId === '') return { problem: 'target' };
  if (!latitude.ok || !longitude.ok || (latitude.value === null) !== (longitude.value === null)) return { problem: 'point' };
  if (draft.mapOnly && (draft.kind !== 'checklist' || latitude.value === null)) return { problem: 'mapOnly' };
  return { input: { name, departmentId: draft.departmentId || null, kind: draft.kind, targetId: draft.targetId, latitude: latitude.value, longitude: longitude.value, mapOnly: draft.mapOnly } };
}

export function draftProblemText(t: TFunction, problem: DraftProblem): string {
  const text: Record<DraftProblem, () => string> = {
    name: () => t('admin.workplaces.nameError', 'Enter the name of the workplace.'),
    target: () => t('admin.workplaces.targetError', 'Choose what the code opens.'),
    point: () => t('admin.workplaces.pointError', 'Type both numbers of the point, or leave both empty.'),
    mapOnly: () => t('admin.workplaces.mapOnlyError', 'A point of the map needs a checklist and both numbers of the place.'),
  };
  return text[problem]();
}
