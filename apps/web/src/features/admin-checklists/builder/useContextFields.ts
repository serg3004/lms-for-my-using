import { useState } from 'react';
import type { TFunction } from 'i18next';
import { updateChecklist } from '../../../shared/api/checklists.js';
import type { ChecklistSummary, ContextField } from '../../../shared/api/types.js';
import { focusNameField } from '../InlineNameField.js';
import { useFlatListDnd } from '../ChecklistSortable.js';
import {
  appendContextField,
  applyContextFieldPatch,
  moveContextField,
  removeContextFieldById,
  reorderContextFields,
  type SaveState,
} from '../domain.js';

/** The fields of «General information»: they are saved at once, not with the «Save» button. */
export function useContextFields(checklist: ChecklistSummary, setSaveState: (state: SaveState) => void, t: TFunction) {
  const [fields, setFields] = useState<ContextField[]>(checklist.contextFields ?? []);
  const [fieldToDelete, setFieldToDelete] = useState<ContextField | null>(null);
  /** PR 413: a field without a name is not sent (the server refuses it and would reject the whole list); it waits for its name. */
  async function persist(next: ContextField[]) {
    const named = next.filter((field) => field.label.trim() !== '');
    await updateChecklist(checklist.id, { contextFields: named.length > 0 ? named : null });
  }
  /** PR 418: the new order is saved at once (all named fields in one request, `order` rewritten 0, 1, 2, …); if it fails the old order comes back. */
  async function commitOrder(next: ContextField[]) {
    if (next === fields) return;
    const previous = fields;
    setFields(next);
    try {
      await persist(next);
    } catch {
      setFields(previous);
      setSaveState({ status: 'error', message: t('admin.checklists.dnd.error', 'Unable to save the new order. The previous order is restored.') });
    }
  }
  // An unnamed field is called by its number: "Field label" would clash with the name input's own label.
  const nameOf = (index: number) => fields[index]?.label || t('admin.checklists.contextFieldNumbered', 'Field {{n}}', { n: index + 1 });
  const dnd = useFlatListDnd({
    ids: fields.map((field) => field.id),
    nameOf: (id) => nameOf(fields.findIndex((field) => field.id === id)),
    onMove: (from, to) => {
      const active = fields[from];
      const over = fields[to];
      if (active && over) void commitOrder(reorderContextFields(fields, active.id, over.id));
    },
    t,
  });
  const updateLocally = (fieldId: string, patch: Partial<ContextField>) => setFields((prev) => applyContextFieldPatch(prev, fieldId, patch));
  return {
    fields, dnd, nameOf, fieldToDelete, setFieldToDelete,
    async rename(fieldId: string, label: string) {
      await persist(applyContextFieldPatch(fields, fieldId, { label }));
      updateLocally(fieldId, { label });
    },
    change(fieldId: string, patch: Partial<ContextField>) {
      updateLocally(fieldId, patch);
      void persist(applyContextFieldPatch(fields, fieldId, patch));
    },
    moveDirection: (fieldId: string, direction: 'up' | 'down') => void commitOrder(moveContextField(fields, fieldId, direction)),
    /** PR 413: the new field is only added on the screen; it is saved with its name. */
    add() {
      const next = appendContextField(fields);
      setFields(next);
      focusNameField(`context-field-${next.at(-1)!.id}`);
    },
    removeAsked() {
      const target = fieldToDelete;
      setFieldToDelete(null);
      if (!target) return;
      const next = removeContextFieldById(fields, target.id);
      setFields(next);
      void persist(next);
    },
  };
}
