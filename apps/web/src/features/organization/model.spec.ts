import { describe, expect, it } from 'vitest';

import type { OrgDepartment, OrgPerson } from '../../shared/api/organizationWorkspace.js';
import { departmentOptions, departmentPath, departmentStats, indexOrganization, progressTone, subtreeIds } from './model.js';

const department = (id: string, parentId: string | null, status: 'active' | 'archived' = 'active'): OrgDepartment => ({
  id, parentId, name: id.toUpperCase(), code: null, description: null, departmentTypeId: null, address: null, timezone: null,
  language: null, status, seeBelow: true, headId: null, workplaces: 0, teamMembers: [],
});
const person = (id: string, departmentId: string | null, assigned: number, completed: number, overdue = 0): OrgPerson => ({
  id, firstName: 'A', lastName: id, status: 'active', role: 'learner', departmentId, positionId: null, position: null, learning: { assigned, completed, overdue },
});

const index = indexOrganization(
  [department('a', null), department('b', 'a'), department('c', 'b'), department('old', 'a', 'archived'), department('d', 'old')],
  [person('p1', 'a', 2, 1), person('p2', 'c', 2, 2, 1), person('p3', null, 5, 5)],
);

describe('organization model', () => {
  it('builds the tree of active departments; a child of an archived one stands at the top', () => {
    expect(index.children(null).map((item) => item.id)).toEqual(['a', 'd']);
    expect([...subtreeIds(index, 'a')]).toEqual(['a', 'b', 'c']);
    expect(departmentPath(index, 'c')).toBe('A / B / C');
    expect(departmentOptions(index, subtreeIds(index, 'b')).map((item) => item.path)).toEqual(['A', 'D']);
  });

  it('counts people, completion and overdue of the whole branch', () => {
    const stats = departmentStats(index, 'a');
    expect(stats).toEqual({ people: 2, nested: 1, percent: 75, overdue: 1, assigned: 4 });
    expect(progressTone(stats)).toBe('ok');
    expect(progressTone(departmentStats(index, 'd'))).toBe('mut');
  });
});
