import type { OrgDepartment, OrgPerson } from '../../shared/api/organizationWorkspace.js';

/** Stage 28.8: what the screen «Организационная структура» counts from the departments and people it received. */

export const personName = (person: Pick<OrgPerson, 'firstName' | 'lastName'>) => `${person.lastName} ${person.firstName}`.trim();

export type OrgIndex = {
  departments: OrgDepartment[];
  people: OrgPerson[];
  byId: Map<string, OrgDepartment>;
  personById: Map<string, OrgPerson>;
  children: (id: string | null) => OrgDepartment[];
};

/** Only active departments make the tree; a department whose parent is archived stands at the top. */
export function indexOrganization(all: OrgDepartment[], people: OrgPerson[]): OrgIndex {
  const departments = all.filter((department) => department.status === 'active');
  const byId = new Map(departments.map((department) => [department.id, department]));
  const grouped = new Map<string | null, OrgDepartment[]>();
  for (const department of departments) {
    const parent = department.parentId && byId.has(department.parentId) ? department.parentId : null;
    grouped.set(parent, [...(grouped.get(parent) ?? []), department]);
  }
  return { departments, people, byId, personById: new Map(people.map((person) => [person.id, person])), children: (id) => grouped.get(id) ?? [] };
}

/** The department and everything nested in it. */
export function subtreeIds(index: OrgIndex, id: string): Set<string> {
  const found = new Set([id]);
  for (const current of found) for (const child of index.children(current)) found.add(child.id);
  return found;
}

/** «Розничная сеть / Магазины Алматы». */
export function departmentPath(index: OrgIndex, id: string): string {
  const names: string[] = [];
  for (let at = index.byId.get(id); at && names.length < 40; at = at.parentId ? index.byId.get(at.parentId) : undefined) names.unshift(at.name);
  return names.join(' / ');
}

export type DepartmentStats = { people: number; nested: number; percent: number; overdue: number; assigned: number };

export function departmentStats(index: OrgIndex, id: string): DepartmentStats {
  const ids = subtreeIds(index, id);
  let people = 0;
  let assigned = 0;
  let completed = 0;
  let overdue = 0;
  for (const person of index.people) {
    if (!person.departmentId || !ids.has(person.departmentId)) continue;
    people += 1;
    assigned += person.learning?.assigned ?? 0;
    completed += person.learning?.completed ?? 0;
    overdue += person.learning?.overdue ?? 0;
  }
  return { people, nested: index.children(id).length, percent: assigned ? Math.round((completed / assigned) * 100) : 0, overdue, assigned };
}

/** The colour of the progress line of a block of the chart. */
export const progressTone = (stats: DepartmentStats): 'ok' | 'warn' | 'bad' | 'mut' => {
  if (!stats.assigned) return 'mut';
  if (stats.percent >= 70) return 'ok';
  return stats.percent >= 40 ? 'warn' : 'bad';
};

/** Departments in the order of the tree, each with its path (for a select). */
export function departmentOptions(index: OrgIndex, without: Set<string> = new Set()): { id: string; path: string }[] {
  const options: { id: string; path: string }[] = [];
  const walk = (parent: string | null) => {
    for (const department of index.children(parent)) {
      if (without.has(department.id)) continue;
      options.push({ id: department.id, path: departmentPath(index, department.id) });
      walk(department.id);
    }
  };
  walk(null);
  return options;
}
