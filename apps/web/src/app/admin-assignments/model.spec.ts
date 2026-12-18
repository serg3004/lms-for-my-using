import { describe, expect, it } from 'vitest';
import {
  EMPTY_ASSIGNMENT_FILTERS,
  calendarDays,
  computeAssignmentStats,
  daysToDue,
  describeAssignments,
  distributionByCourse,
  filterAssignmentRows,
  isOpenAssignment,
  findCourseTitle,
  findGroupLabel,
  findUserLabel,
  getUserLabel,
  type Assignment,
  type Course,
  type Group,
  type User,
} from './model.js';

const user: User = { id: 'u1', email: 'a@b.com', firstName: 'Иван', lastName: 'Петров', middleName: null, status: 'active' };
const course: Course = { id: 'c1', organizationId: 'org1', title: 'Course One', status: 'published' };
const group: Group = { id: 'g1', organizationId: 'org1', name: 'Group One', status: 'active' };

describe('getUserLabel', () => {
  it('joins last and first name', () => {
    expect(getUserLabel(user)).toBe('Петров Иван');
  });

  it('falls back to email when no name', () => {
    expect(getUserLabel({ ...user, firstName: '', lastName: '' })).toBe('a@b.com');
  });
});

describe('findCourseTitle', () => {
  it('returns the course title when found', () => {
    expect(findCourseTitle([course], 'c1')).toBe('Course One');
  });

  it('falls back to the id when not found', () => {
    expect(findCourseTitle([course], 'missing')).toBe('missing');
  });
});

describe('findUserLabel', () => {
  it('returns fallback when userId is null', () => {
    expect(findUserLabel([user], null, 'fallback')).toBe('fallback');
  });

  it('returns the user label when found', () => {
    expect(findUserLabel([user], 'u1', 'fallback')).toBe('Петров Иван');
  });

  it('returns the id when the user is not found', () => {
    expect(findUserLabel([user], 'missing', 'fallback')).toBe('missing');
  });
});

describe('findGroupLabel', () => {
  it('returns fallback when groupId is null', () => {
    expect(findGroupLabel([group], null, 'fallback')).toBe('fallback');
  });

  it('returns the group name when found', () => {
    expect(findGroupLabel([group], 'g1', 'fallback')).toBe('Group One');
  });

  it('returns the id when the group is not found', () => {
    expect(findGroupLabel([group], 'missing', 'fallback')).toBe('missing');
  });
});

describe('computeAssignmentStats', () => {
  const now = new Date('2026-08-05T00:00:00Z').getTime();
  const day = 24 * 60 * 60 * 1000;

  const assignments: Assignment[] = [
    { id: '1', courseId: 'c1', userId: 'u1', groupId: null, status: 'assigned', dueAt: new Date(now + 2 * day).toISOString() },
    { id: '2', courseId: 'c1', userId: 'u1', groupId: null, status: 'assigned', dueAt: new Date(now - 2 * day).toISOString() },
    { id: '3', courseId: 'c1', userId: 'u1', groupId: null, status: 'assigned', dueAt: null },
    { id: '4', courseId: 'c1', userId: 'u1', groupId: null, status: 'completed', dueAt: null },
    { id: '5', courseId: 'c1', userId: 'u1', groupId: null, status: 'cancelled', dueAt: null },
  ];

  it('counts active, due this week, overdue, and completed assignments', () => {
    expect(computeAssignmentStats(assignments, now)).toEqual({
      active: 3,
      dueThisWeek: 1,
      overdue: 1,
      completed: 1,
    });
  });

  it('returns zeros for an empty list', () => {
    expect(computeAssignmentStats([], now)).toEqual({ active: 0, dueThisWeek: 0, overdue: 0, completed: 0 });
  });
});

describe('stage 27.10: the look, the filters and the calendar of assignments', () => {
  const NOW = new Date('2027-03-10T10:00:00').getTime();
  const courses: Course[] = [{ ...course, _count: { lessons: 4 } }, { id: 'c2', organizationId: 'org1', title: 'Course Two', status: 'published' }];
  const base: Assignment = { id: 'a1', courseId: 'c1', userId: 'u1', groupId: null, status: 'assigned', dueAt: '2027-03-20T00:00:00', source: 'manual' };
  const progress = (lessonId: string | null, status = 'completed') => ({ id: `p${lessonId}`, courseId: 'c1', lessonId, userId: 'u1', status, score: null, completedAt: null });

  it('tells overdue, in progress, assigned, done and cancelled apart', () => {
    const rows = describeAssignments([
      { ...base, id: 'late', dueAt: '2027-03-01T00:00:00' },
      { ...base, id: 'started' },
      { ...base, id: 'new', userId: 'u2' },
      { ...base, id: 'finished', status: 'completed' },
      { ...base, id: 'stopped', status: 'cancelled' },
    ], courses, [progress('l1')], NOW);
    expect(Object.fromEntries(rows.map((row) => [row.id, row.look]))).toEqual({ late: 'overdue', started: 'progress', new: 'assigned', finished: 'done', stopped: 'cancelled' });
  });

  it('counts the lessons done out of the lessons of the course', () => {
    const [started, none] = describeAssignments([base, { ...base, id: 'b', userId: 'u2' }], courses, [progress('l1'), progress('l2'), progress('l3', 'in_progress')], NOW);
    expect(started?.percent).toBe(50);
    expect(none?.percent).toBe(0);
  });

  it('takes a course completion record as the whole course', () => {
    const [row] = describeAssignments([base], courses, [progress(null)], NOW);
    expect(row?.percent).toBe(100);
  });

  it('filters by status, course, source, due range and text, overdue first', () => {
    const rows = describeAssignments([
      { ...base, id: 'a', dueAt: '2027-03-25T00:00:00' },
      { ...base, id: 'b', dueAt: '2027-03-01T00:00:00', source: 'rule' },
      { ...base, id: 'c', courseId: 'c2', dueAt: '2027-04-01T00:00:00' },
    ], courses, [], NOW);
    const text = (row: { courseId: string }) => (row.courseId === 'c1' ? 'Ivanov Course One' : 'Petrov Course Two');
    expect(filterAssignmentRows(rows, EMPTY_ASSIGNMENT_FILTERS, text).map((row) => row.id)).toEqual(['b', 'a', 'c']);
    expect(filterAssignmentRows(rows, { ...EMPTY_ASSIGNMENT_FILTERS, source: 'rule' }, text).map((row) => row.id)).toEqual(['b']);
    expect(filterAssignmentRows(rows, { ...EMPTY_ASSIGNMENT_FILTERS, courseId: 'c2' }, text).map((row) => row.id)).toEqual(['c']);
    expect(filterAssignmentRows(rows, { ...EMPTY_ASSIGNMENT_FILTERS, from: '2027-03-20', to: '2027-03-31' }, text).map((row) => row.id)).toEqual(['a']);
    expect(filterAssignmentRows(rows, { ...EMPTY_ASSIGNMENT_FILTERS, query: 'petrov' }, text).map((row) => row.id)).toEqual(['c']);
    expect(filterAssignmentRows(rows, { ...EMPTY_ASSIGNMENT_FILTERS, look: 'overdue' }, text).map((row) => row.id)).toEqual(['b']);
  });

  it('counts the days of a month and splits each day', () => {
    const rows = describeAssignments([
      { ...base, id: 'a', dueAt: '2027-03-15T00:00:00' },
      { ...base, id: 'b', dueAt: '2027-03-15T00:00:00', status: 'completed' },
      { ...base, id: 'c', dueAt: '2027-03-01T00:00:00' },
    ], courses, [], NOW);
    const days = calendarDays(rows, 2027, 2);
    expect(days).toHaveLength(31);
    expect(days[14]).toMatchObject({ key: '2027-03-15', open: 1, done: 1, overdue: 0 });
    expect(days[0]).toMatchObject({ overdue: 1 });
  });

  it('splits the assignments of each course by look and skips courses without any', () => {
    const rows = describeAssignments([base, { ...base, id: 'b', status: 'completed' }], courses, [], NOW);
    const cards = distributionByCourse(rows, courses);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.total).toBe(2);
    expect(cards[0]?.parts.map((part) => part.look)).toEqual(['assigned', 'done']);
  });

  it('counts whole days to the due date from local midnight', () => {
    expect(daysToDue('2027-03-12T08:00:00', NOW)).toBe(2);
    expect(daysToDue('2027-03-10T23:00:00', NOW)).toBe(0);
    expect(daysToDue('2027-03-08T01:00:00', NOW)).toBe(-2);
  });

  it('only an assigned (open) record can change its date', () => {
    expect(isOpenAssignment({ status: 'assigned' })).toBe(true);
    expect(isOpenAssignment({ status: 'completed' })).toBe(false);
  });
});
