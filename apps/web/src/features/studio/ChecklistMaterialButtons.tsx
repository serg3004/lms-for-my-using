import { createChecklistItem, createChecklistItemGroup } from '../../shared/api/checklists.js';
import type { ChecklistItemGroup, ChecklistItemSummary } from '../../shared/api/types.js';
import { MaterialButtons } from './MaterialButtons.js';
import { appendChecklist, exportChecklist, readChecklist, type ChecklistMaterial } from './material.js';
import { checklistTemplates } from './templates.js';

type Props = {
  checklistId: string;
  name: string;
  disabled: boolean;
  groups: ChecklistItemGroup[];
  items: ChecklistItemSummary[];
  onGroup: (group: ChecklistItemGroup) => void;
  onItem: (item: ChecklistItemSummary) => void;
};

/** Templates and export of a checklist: the loaded sections and items are created one by one, in order. */
export function ChecklistMaterialButtons({ checklistId, name, disabled, groups, items, onGroup, onItem }: Props) {
  const append = (material: ChecklistMaterial) => appendChecklist(checklistId, material, {
    group: async (id, input) => { const group = await createChecklistItemGroup(id, input); onGroup(group); return group; },
    item: async (id, input) => onItem(await createChecklistItem(id, input)),
  });
  return <MaterialButtons disabled={disabled} fileName={name} templates={checklistTemplates} current={() => exportChecklist(groups, items)} read={readChecklist} onAppend={append} />;
}
