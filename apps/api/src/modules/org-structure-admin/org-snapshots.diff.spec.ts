import { competencyLevel } from './competencies.service';
import { diffOrgTree } from './org-snapshots.diff';

describe('diffOrgTree', () => {
  const saved = [
    { id: 'a', name: 'Retail', parentId: null },
    { id: 'b', name: 'Shop', parentId: 'a' },
    { id: 'c', name: 'Old', parentId: null },
  ];

  it('reports added, renamed, moved and removed departments', () => {
    const current = [
      { id: 'a', name: 'Retail group', parentId: null },
      { id: 'b', name: 'Shop', parentId: null },
      { id: 'd', name: 'New', parentId: 'a' },
    ];
    expect(diffOrgTree(saved, current)).toEqual([
      { kind: 'renamed', departmentId: 'a', name: 'Retail group', from: 'Retail', to: 'Retail group' },
      { kind: 'moved', departmentId: 'b', name: 'Shop', from: 'Retail group', to: null },
      { kind: 'added', departmentId: 'd', name: 'New' },
      { kind: 'removed', departmentId: 'c', name: 'Old' },
    ]);
  });

  it('reports nothing for an unchanged tree', () => {
    expect(diffOrgTree(saved, saved)).toEqual([]);
  });
});

describe('competencyLevel', () => {
  it('scales finished courses to 0..3 and is 0 without courses', () => {
    expect(competencyLevel(0, 0)).toBe(0);
    expect(competencyLevel(0, 4)).toBe(0);
    expect(competencyLevel(1, 2)).toBe(2);
    expect(competencyLevel(2, 2)).toBe(3);
    expect(competencyLevel(5, 2)).toBe(3);
  });
});
