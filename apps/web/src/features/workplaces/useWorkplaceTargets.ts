import { listChecklists } from '../../shared/api/checklists.js';
import { listCourses } from '../../shared/api/courses.js';
import { listDepartments } from '../../shared/api/departments.js';
import { listLongreads } from '../../shared/api/longreads.js';
import { listMaterialLibrary } from '../../shared/api/materialLibrary.js';
import type { WorkplaceKind } from '../../shared/api/workplaces.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

type TargetOption = { id: string; title: string };
export type WorkplaceChoices = { departments: TargetOption[]; targets: Record<WorkplaceKind, TargetOption[]> };

const PAGE = 100;

/** The objects a workplace can open and the departments it can belong to, read once when the dialog opens. A list that fails stays empty. */
export function useWorkplaceChoices(messages: { unauthenticated: string; error: string }) {
  return useAsyncData<WorkplaceChoices>(async () => {
    const [checklists, courses, materials, longreads, departments] = await Promise.all([
      listChecklists().catch(() => []),
      listCourses({ page: 1, pageSize: PAGE }).then((result) => result.items).catch(() => []),
      listMaterialLibrary().catch(() => []),
      listLongreads({ page: 1, perPage: PAGE }).then((result) => result.items).catch(() => []),
      listDepartments({ page: 1, pageSize: PAGE }).then((result) => result.items).catch(() => []),
    ]);
    const pick = (items: { id: string; title?: string; name?: string }[]) => items.map((item) => ({ id: item.id, title: item.title ?? item.name ?? '' }));
    return {
      departments: pick(departments),
      targets: { checklist: pick(checklists.filter((item) => item.status !== 'archived')), course: pick(courses), material: pick(materials.filter((item) => item.status === 'active')), longread: pick(longreads) },
    };
  }, [], messages);
}
