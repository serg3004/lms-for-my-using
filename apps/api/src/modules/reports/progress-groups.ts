import type { CourseUserRow } from './course-analytics.js';
import { personName } from './person-name.js';
import { ProgressBucket, sortProgressRows, type ProgressDimension, type ProgressRow } from './progress-analytics.js';

export type UserMeta = {
  department: Map<string, { id: string; name: string }>;
  groups: Map<string, Array<{ id: string; name: string }>>;
  position: Map<string, string>;
};

type Names = {
  meta: UserMeta;
  users: ReadonlyMap<string, { firstName: string; lastName: string; email: string }>;
  titles: ReadonlyMap<string, string>;
  status: ReadonlyMap<string, string>;
};

type Place = { id: string; name: string; department?: string; position?: string; group?: string; courseStatus?: string };

/** Where one (employee, course) pair is counted in the chosen slice; a person in several groups is counted in each. */
function placesOf(dimension: ProgressDimension, row: CourseUserRow, { meta, users, titles, status }: Names): Place[] {
  if (dimension === 'courses') return [{ id: row.courseId, name: titles.get(row.courseId) ?? '', courseStatus: status.get(row.courseId) }];
  if (dimension === 'departments') {
    const department = meta.department.get(row.userId);
    return [{ id: department?.id ?? 'none', name: department?.name ?? '—' }];
  }
  const groups = meta.groups.get(row.userId) ?? [];
  if (dimension === 'users') {
    return [{
      id: row.userId,
      name: personName(users.get(row.userId)),
      department: meta.department.get(row.userId)?.name ?? '—',
      position: meta.position.get(row.userId) ?? '—',
      group: groups.map((group) => group.name).join(', ') || '—',
    }];
  }
  return groups.length === 0 ? [{ id: 'none', name: '—' }] : groups.map((group) => ({ id: group.id, name: group.name }));
}

/** The lines of a slice by people, courses, departments or groups, with their numbers, ordered by name. */
export function groupProgressRows(dimension: ProgressDimension, rows: CourseUserRow[], names: Names): ProgressRow[] {
  const buckets = new Map<string, { row: Place; bucket: ProgressBucket; people: Set<string> }>();
  for (const row of rows) {
    for (const place of placesOf(dimension, row, names)) {
      const entry = buckets.get(place.id) ?? { row: place, bucket: new ProgressBucket(), people: new Set<string>() };
      entry.bucket.addRow(row);
      entry.people.add(row.userId);
      buckets.set(place.id, entry);
    }
  }
  return sortProgressRows([...buckets.values()].map(({ row, bucket, people }) => ({ ...row, people: people.size, ...bucket.counts() })), 'name', 'asc');
}

/** People go as in the list of users, newest accounts first, and the one who looks at the report comes last; the rest by name. */
export function inListOrder<Row extends { id: string }>(dimension: string, rows: Row[], viewerId: string, users: ReadonlyMap<string, { createdAt?: Date }>): Row[] {
  if (dimension !== 'users') return rows;
  const joined = (id: string) => (id === viewerId ? 0 : users.get(id)?.createdAt?.getTime() ?? 0);
  return [...rows].sort((a, b) => joined(b.id) - joined(a.id));
}
