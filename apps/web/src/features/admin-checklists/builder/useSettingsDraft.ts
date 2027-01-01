import { useState, type Dispatch, type SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import type { ChecklistSummary } from '../../../shared/api/types.js';
import { storedDraft, type SettingsDraft } from './settingsDraft.js';

export type DraftSetters = { [K in keyof SettingsDraft]: Dispatch<SetStateAction<SettingsDraft[K]>> };

function fieldSetter<K extends keyof SettingsDraft>(setDraft: Dispatch<SetStateAction<SettingsDraft>>, key: K) {
  return (value: SetStateAction<SettingsDraft[K]>) => setDraft((previous) => {
    const next = typeof value === 'function' ? (value as (current: SettingsDraft[K]) => SettingsDraft[K])(previous[key]) : value;
    return Object.is(next, previous[key]) ? previous : { ...previous, [key]: next };
  });
}

/** The settings as typed, with one setter per field that stays the same for the whole life of the editor. */
export function useSettingsDraft(checklist: ChecklistSummary, t: TFunction) {
  const [draft, setDraft] = useState(() => storedDraft(checklist, t));
  const [set] = useState(() => Object.fromEntries(
    (Object.keys(draft) as (keyof SettingsDraft)[]).map((key) => [key, fieldSetter(setDraft, key)]),
  ) as DraftSetters);
  return { draft, set, reset: () => setDraft(storedDraft(checklist, t)) };
}
