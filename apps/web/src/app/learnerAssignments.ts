import { formatDate } from '../shared/formatDate.js';
import type { AssignmentSummary } from '../shared/api/types.js';

export type ExtendedAssignment = AssignmentSummary & {
  courseTitle?: string | null;
  course?: { title?: string | null } | null;
  userName?: string | null;
  groupName?: string | null;
};

export function getCourseTitle(a: ExtendedAssignment) {
  return a.courseTitle ?? a.course?.title ?? null;
}

/** «Сначала ближайшие»: assignments without a date go last. */
export const dueTime = (a: ExtendedAssignment) => (a.dueAt ? Date.parse(a.dueAt) : Number.MAX_SAFE_INTEGER);

export function isOverdue(dueAt: string | null) {
  return dueAt !== null && new Date(dueAt) < new Date();
}

export function isDueThisWeek(dueAt: string | null) {
  if (!dueAt) return false;
  const due = new Date(dueAt);
  const now = new Date();
  const weekAhead = new Date(now);
  weekAhead.setDate(now.getDate() + 7);
  return due >= now && due <= weekAhead;
}

export function formatDueDate(dueAt: string | null) {
  if (!dueAt) return null;
  return formatDate(dueAt, undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

export function getEffectiveStatus(a: ExtendedAssignment): 'overdue' | 'completed' | 'assigned' {
  if (a.status === 'completed') return 'completed';
  if (isOverdue(a.dueAt)) return 'overdue';
  return 'assigned';
}

export const STATUS_BADGE = {
  overdue:   { labelKey: 'assignments.statusBadgeUrgent',  bg: 'var(--color-danger-soft)', color: 'var(--color-danger-text)' },
  assigned:  { labelKey: 'assignments.statusBadgeActive',  bg: 'var(--color-accent-soft)', color: 'var(--color-primary)' },
  completed: { labelKey: 'assignments.statusBadgeDone',    bg: 'var(--color-success-bg)', color: 'var(--color-success)' },
} as const;

export const TYPE_BADGE = { labelKey: 'assignments.typeBadgeCourse', bg: 'var(--color-accent-soft)', color: 'var(--color-primary)' } as const;
