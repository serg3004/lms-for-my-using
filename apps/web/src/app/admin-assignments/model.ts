export type Course = { id: string; organizationId: string; title: string; status: string; color?: string | null; coverIcon?: string | null; coverUpdatedAt?: string | null; _count?: { lessons: number } };
export type User = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  middleName: string | null;
  status: string;
  department?: { id: string; name: string } | null;
  groups?: { id: string; name: string }[];
  memberships?: { role: string }[];
};
export type Group = { id: string; organizationId: string; name: string; status: string };
export type Department = { id: string; organizationId: string; name: string; status: string; parentId?: string | null };
export type AssignmentStatus = 'assigned' | 'completed' | 'cancelled';
export type Assignment = {
  id: string;
  courseId: string;
  userId: string | null;
  groupId: string | null;
  departmentId?: string | null;
  includeDescendants?: boolean;
  status: string;
  dueAt: string | null;
  /** Stage 27.6/27.9: `manual`, `rule` (automatic assignment), `recert` (certificate renewal) or `competency`. */
  source?: string;
  /** Stage 28.5: the share of the course recorded by hand («Записать прогресс»); the shown share never goes below it. */
  progressPercent?: number | null;
  folderId?: string | null;
};
export type Progress = {
  id: string;
  courseId: string;
  lessonId: string | null;
  userId: string;
  status: string;
  score: number | null;
  completedAt: string | null;
};


export function getUserLabel(user: User): string {
  const fullName = [user.lastName, user.firstName].filter(Boolean).join(' ');
  return fullName || user.email;
}

export function findCourseTitle(courses: Course[], courseId: string): string {
  return courses.find((c) => c.id === courseId)?.title ?? courseId;
}

export function findUserLabel(users: User[], userId: string | null, fallback: string): string {
  if (!userId) return fallback;
  const user = users.find((u) => u.id === userId);
  return user ? getUserLabel(user) : userId;
}

export function findGroupLabel(groups: Group[], groupId: string | null, fallback: string): string {
  if (!groupId) return fallback;
  const group = groups.find((g) => g.id === groupId);
  return group ? group.name : groupId;
}

function findDepartmentLabel(departments: Department[], departmentId: string | null, fallback: string): string {
  if (!departmentId) return fallback;
  const department = departments.find((d) => d.id === departmentId);
  return department ? department.name : departmentId;
}

export type AssignmentStats = { active: number; dueThisWeek: number; overdue: number; completed: number };

export function computeAssignmentStats(assignments: Assignment[], now: number): AssignmentStats {
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const active = assignments.filter((a) => a.status === 'assigned').length;
  const dueThisWeek = assignments.filter((a) => {
    if (a.status !== 'assigned' || !a.dueAt) return false;
    const dueTime = new Date(a.dueAt).getTime();
    return dueTime >= now && dueTime - now <= weekMs;
  }).length;
  const overdue = assignments.filter((a) => {
    if (a.status !== 'assigned' || !a.dueAt) return false;
    return new Date(a.dueAt).getTime() < now;
  }).length;
  const completed = assignments.filter((a) => a.status === 'completed').length;
  return { active, dueThisWeek, overdue, completed };
}

// ── Stage 27.10: the view of the assignments list (status tiles, filters, calendar, by course) ────────────────────

const DAY_MS = 24 * 60 * 60 * 1000;

/** What the person sees: the stored status plus «in progress» (the learner has started) and «overdue» (open and past the date). */
export type AssignmentLook = 'assigned' | 'progress' | 'done' | 'overdue' | 'cancelled';
export const ASSIGNMENT_LOOKS: AssignmentLook[] = ['assigned', 'progress', 'done', 'overdue', 'cancelled'];
export const ASSIGNMENT_SOURCES = ['manual', 'rule', 'position', 'recert', 'competency', 'self'] as const;

export type AssignmentFilters = {
  query: string;
  look: AssignmentLook | '';
  courseId: string;
  source: string;
  from: string;
  to: string;
  /** A single day picked in the calendar, `YYYY-MM-DD`. */
  day: string;
};
export const EMPTY_ASSIGNMENT_FILTERS: AssignmentFilters = { query: '', look: '', courseId: '', source: '', from: '', to: '', day: '' };

export type AssignmentRow = Assignment & { look: AssignmentLook; percent: number | null };

/** `YYYY-MM-DD` of a date in the browser's own time zone: the key of a calendar day. */
export function dayKey(value: string | number | Date): string {
  const date = new Date(value);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Whole days from today to the due date (negative: days past it); the day starts at local midnight. */
export function daysToDue(dueAt: string, now: number): number {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const due = new Date(dueAt);
  due.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - start.getTime()) / DAY_MS);
}

/** The look and the progress of every assignment: a person's lessons done out of the lessons of the course. */
export function describeAssignments(assignments: Assignment[], courses: Course[], progressItems: Progress[], now: number): AssignmentRow[] {
  const byPair = new Map<string, Progress[]>();
  for (const item of progressItems) {
    const key = `${item.userId}:${item.courseId}`;
    byPair.set(key, [...(byPair.get(key) ?? []), item]);
  }
  const lessons = new Map(courses.map((course) => [course.id, course._count?.lessons ?? 0]));
  return assignments.map((assignment) => {
    const items = assignment.userId ? byPair.get(`${assignment.userId}:${assignment.courseId}`) ?? [] : [];
    const done = items.filter((item) => item.status === 'completed');
    const courseDone = done.some((item) => item.lessonId === null);
    const total = lessons.get(assignment.courseId) ?? 0;
    const recorded = assignment.progressPercent ?? 0;
    let percent: number | null = null;
    if (assignment.status === 'completed') percent = 100;
    else if (assignment.userId) percent = courseDone ? 100 : Math.max(recorded, total > 0 ? Math.min(100, Math.round((done.filter((item) => item.lessonId !== null).length / total) * 100)) : items.length > 0 ? 50 : 0);
    let look: AssignmentLook;
    if (assignment.status === 'completed') look = 'done';
    else if (assignment.status === 'cancelled') look = 'cancelled';
    else if (assignment.dueAt && new Date(assignment.dueAt).getTime() < now) look = 'overdue';
    else look = items.length > 0 || recorded > 0 ? 'progress' : 'assigned';
    return { ...assignment, look, percent };
  });
}

export function isOpenAssignment(row: Pick<Assignment, 'status'>): boolean {
  return row.status === 'assigned';
}

/** Applies the search, the chips and the picked calendar day; `labels` gives the learner and course text searched. */
export function filterAssignmentRows(rows: AssignmentRow[], filters: AssignmentFilters, labels: (row: AssignmentRow) => string): AssignmentRow[] {
  const query = filters.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.look && row.look !== filters.look) return false;
    if (filters.courseId && row.courseId !== filters.courseId) return false;
    if (filters.source && (row.source ?? 'manual') !== filters.source) return false;
    if (filters.from && (!row.dueAt || dayKey(row.dueAt) < filters.from)) return false;
    if (filters.to && (!row.dueAt || dayKey(row.dueAt) > filters.to)) return false;
    if (filters.day && (!row.dueAt || dayKey(row.dueAt) !== filters.day)) return false;
    return !query || labels(row).toLowerCase().includes(query);
  }).sort((a, b) => {
    if (a.look === 'overdue' && b.look !== 'overdue') return -1;
    if (b.look === 'overdue' && a.look !== 'overdue') return 1;
    return (a.dueAt ? new Date(a.dueAt).getTime() : Infinity) - (b.dueAt ? new Date(b.dueAt).getTime() : Infinity);
  });
}

export function countByLook(rows: AssignmentRow[]): Record<AssignmentLook, number> {
  const counts: Record<AssignmentLook, number> = { assigned: 0, progress: 0, done: 0, overdue: 0, cancelled: 0 };
  for (const row of rows) counts[row.look] += 1;
  return counts;
}

/** Assignments of each calendar day of one month, split into overdue / still to do / done. */
export function calendarDays(rows: AssignmentRow[], year: number, month: number): { key: string; day: number; overdue: number; open: number; done: number }[] {
  const days = new Date(year, month + 1, 0).getDate();
  const byDay = new Map<string, AssignmentRow[]>();
  for (const row of rows) {
    if (!row.dueAt) continue;
    const key = dayKey(row.dueAt);
    byDay.set(key, [...(byDay.get(key) ?? []), row]);
  }
  return Array.from({ length: days }, (_, index) => {
    const day = index + 1;
    const key = dayKey(new Date(year, month, day));
    const list = byDay.get(key) ?? [];
    const overdue = list.filter((row) => row.look === 'overdue').length;
    const done = list.filter((row) => row.look === 'done').length;
    return { key, day, overdue, done, open: list.length - overdue - done };
  });
}

/** Each course with at least one assignment and how its assignments split by look. */
export function distributionByCourse(rows: AssignmentRow[], courses: Course[]): { course: Course; total: number; parts: { look: AssignmentLook; count: number }[] }[] {
  return courses.flatMap((course) => {
    const own = rows.filter((row) => row.courseId === course.id);
    if (own.length === 0) return [];
    const counts = countByLook(own);
    return [{ course, total: own.length, parts: ASSIGNMENT_LOOKS.map((look) => ({ look, count: counts[look] })).filter((part) => part.count > 0) }];
  });
}

/** Who an assignment is for, as the list and the export name it: the learner, the group or the department. */
export function assigneeLabel(
  assignment: Pick<Assignment, 'userId' | 'groupId' | 'departmentId' | 'includeDescendants'>,
  data: { users: User[]; groups: Group[]; departments: Department[] },
  words: { group: string; department: string; nested: string },
): string {
  if (assignment.userId) return findUserLabel(data.users, assignment.userId, assignment.userId);
  if (assignment.groupId) return findGroupLabel(data.groups, assignment.groupId, words.group);
  const name = findDepartmentLabel(data.departments, assignment.departmentId ?? null, words.department);
  return assignment.includeDescendants ? `${name} (${words.nested})` : name;
}
