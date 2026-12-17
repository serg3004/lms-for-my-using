export type SnapshotDepartment = { id: string; name: string; parentId: string | null };
type SnapshotChange = { kind: 'added' | 'renamed' | 'moved' | 'removed'; departmentId: string; name: string; from?: string | null; to?: string | null };

/** Stage 27.8: what happened to the department tree since a snapshot was taken (added, renamed, moved, removed). */
export function diffOrgTree(saved: SnapshotDepartment[], current: SnapshotDepartment[]): SnapshotChange[] {
  const before = new Map(saved.map((department) => [department.id, department]));
  const now = new Map(current.map((department) => [department.id, department]));
  const changes: SnapshotChange[] = [];

  for (const department of current) {
    const old = before.get(department.id);
    if (!old) {
      changes.push({ kind: 'added', departmentId: department.id, name: department.name });
      continue;
    }
    if (old.name !== department.name) {
      changes.push({ kind: 'renamed', departmentId: department.id, name: department.name, from: old.name, to: department.name });
    }
    if ((old.parentId ?? null) !== (department.parentId ?? null)) {
      changes.push({
        kind: 'moved',
        departmentId: department.id,
        name: department.name,
        from: old.parentId ? (now.get(old.parentId)?.name ?? before.get(old.parentId)?.name ?? null) : null,
        to: department.parentId ? (now.get(department.parentId)?.name ?? null) : null,
      });
    }
  }
  for (const old of saved) {
    if (!now.has(old.id)) changes.push({ kind: 'removed', departmentId: old.id, name: old.name });
  }
  return changes;
}
