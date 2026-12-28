import { createChecklistItem, createChecklistItemGroup } from '../../shared/api/checklists.js';
import type { ChecklistItemGroup, ChecklistItemSummary } from '../../shared/api/types.js';
import { MaterialButtons } from './MaterialButtons.js';
import { exportChecklist, readChecklist, type ChecklistMaterial } from './material.js';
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
  async function append(material: ChecklistMaterial) {
    for (const section of material.sections) {
      const group = section.title.trim() ? await createChecklistItemGroup(checklistId, { title: section.title }) : null;
      if (group) onGroup(group);
      for (const item of section.items) onItem(await createChecklistItem(checklistId, { ...item, scaleId: null, ...(group ? { groupId: group.id } : {}) }));
    }
  }
  return <MaterialButtons disabled={disabled} fileName={name} templates={checklistTemplates} current={() => exportChecklist(groups, items)} read={readChecklist} onAppend={append} />;
}
