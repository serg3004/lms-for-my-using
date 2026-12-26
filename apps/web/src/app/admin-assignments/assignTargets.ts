import type { Department, User } from './model.js';
import type { AssignmentsData } from './useAssignmentsData.js';

export type AssignTarget = 'users' | 'group' | 'department';
export type AssignChoice = { courseId: string; target: AssignTarget; picked: ReadonlySet<string>; groupId: string; departmentId: string; nested: boolean };

export const isActiveUser = (user: User) => user.status !== 'inactive' && user.status !== 'deactivated';

/** The department and, with `nested`, everything under it. */
export function departmentTree(departments: Department[], rootId: string, nested: boolean): Set<string> {
  const ids = new Set([rootId]);
  if (!nested) return ids;
  for (let grown = true; grown;) {
    grown = false;
    for (const department of departments) {
      if (department.parentId && ids.has(department.parentId) && !ids.has(department.id)) { ids.add(department.id); grown = true; }
    }
  }
  return ids;
}

function peopleOf(data: AssignmentsData, choice: AssignChoice): string[] {
  if (choice.target === 'users') return [...choice.picked];
  if (choice.target === 'group') return data.users.filter((user) => isActiveUser(user) && user.groups?.some((group) => group.id === choice.groupId)).map((user) => user.id);
  const tree = departmentTree(data.departments, choice.departmentId, choice.nested);
  return data.users.filter((user) => isActiveUser(user) && user.department && tree.has(user.department.id)).map((user) => user.id);
}

/**
 * Who the window would assign the course to: learners who already have it (not cancelled) are skipped. A group or a department
 * is one assignment of its own, so there its people are only counted, and the same group cannot get the course twice.
 */
export function assignmentPlan(data: AssignmentsData, choice: AssignChoice): { add: string[]; skipped: number; repeated: boolean } {
  const live = data.assignments.filter((item) => item.courseId === choice.courseId && item.status !== 'cancelled');
  const people = peopleOf(data, choice);
  if (choice.target === 'users') {
    const has = new Set(live.map((item) => item.userId));
    const add = people.filter((id) => !has.has(id));
    return { add, skipped: people.length - add.length, repeated: false };
  }
  const repeated = live.some((item) => (choice.target === 'group' ? item.groupId === choice.groupId : item.departmentId === choice.departmentId));
  return repeated ? { add: [], skipped: people.length, repeated } : { add: people, skipped: 0, repeated };
}
