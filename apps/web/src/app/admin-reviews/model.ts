// Stage 27.11 and 28.5: one list of works to check from three sources: practical work of lessons, free-text test answers and submitted checklists.
import type { ChecklistInstanceSummary } from '../../shared/api/types.js';

type ReviewSource = 'work' | 'assessment' | 'checklist';
export type ReviewKind = 'photo' | 'practical' | 'workplace_check' | 'answer' | 'checklist';
export type ReviewState = 'pending' | 'reviewed';

export type AssessmentReviewAnswer = {
  id: string;
  employee: { firstName: string; lastName: string };
  assessment: string;
  question: string;
  response: string;
  dueAt: string;
  maxScore: number;
  canReview: boolean;
  canReturn?: boolean;
  state?: ReviewState;
  score?: number;
  comment?: string;
  reviewedAt?: string;
};

export type WorkItem = {
  id: string;
  kind: 'photo' | 'practical' | 'workplace_check';
  text: string | null;
  fileName: string | null;
  status: 'new' | 'accepted' | 'returned';
  score: number | null;
  comment: string | null;
  submittedAt: string;
  createdAt: string;
  reviewedAt: string | null;
  course: { title: string };
  user: { firstName: string; lastName: string; email: string };
};

export type ReviewRow = {
  key: string;
  source: ReviewSource;
  kind: ReviewKind;
  id: string;
  person: string;
  /** For the initials of the circle. */
  initials?: { first: string; last: string };
  /** The place in the queue: practical works keep the order they arrived in, the others go by their date. */
  order?: string;
  fileName?: string;
  decision?: 'accepted' | 'returned';
  title: string;
  subtitle: string;
  text: string;
  at: string;
  state: ReviewState;
  canReview: boolean;
  canReturn?: boolean;
  maxScore?: number;
  score?: number;
  comment?: string;
  passed?: boolean | null;
  percentage?: number | null;
};

export type ReviewFilters = { source: 'all' | ReviewSource; search: string };
export const EMPTY_REVIEW_FILTERS: ReviewFilters = { source: 'all', search: '' };

export function fullName(person: { firstName?: string | null; lastName?: string | null } | undefined | null): string {
  return [person?.firstName, person?.lastName].filter(Boolean).join(' ').trim();
}

export function assessmentRows(answers: AssessmentReviewAnswer[], state: ReviewState): ReviewRow[] {
  return answers.map((answer) => ({
    key: `assessment:${answer.id}`,
    source: 'assessment',
    kind: 'answer',
    id: answer.id,
    person: fullName(answer.employee),
    title: answer.assessment,
    subtitle: answer.question,
    text: answer.response,
    at: state === 'reviewed' ? (answer.reviewedAt ?? answer.dueAt) : answer.dueAt,
    state,
    canReview: state === 'pending' && answer.canReview,
    canReturn: state === 'pending' && answer.canReturn === true,
    maxScore: answer.maxScore,
    score: answer.score,
    comment: answer.comment,
  }));
}

export function checklistRows(
  instances: ChecklistInstanceSummary[],
  state: ReviewState,
  names: ReadonlyMap<string, string>,
  guestLabel: string,
): ReviewRow[] {
  return instances.map((instance) => ({
    key: `checklist:${instance.id}`,
    source: 'checklist',
    kind: 'checklist',
    id: instance.id,
    person: instance.isGuest ? (instance.guestName?.trim() || guestLabel) : (names.get(instance.userId) ?? ''),
    title: instance.checklist?.title ?? '',
    subtitle: '',
    text: '',
    at: (state === 'reviewed' ? instance.completedAt : instance.submittedAt) ?? instance.updatedAt,
    state,
    canReview: state === 'pending',
    passed: instance.passed,
    percentage: instance.percentage,
  }));
}

export function workRows(items: WorkItem[], state: ReviewState): ReviewRow[] {
  return items.map((work) => ({
    key: `work:${work.id}`,
    source: 'work',
    kind: work.kind,
    id: work.id,
    // «Фамилия Имя», as in the reference.
    person: [work.user.lastName, work.user.firstName].filter(Boolean).join(' ') || work.user.email,
    initials: { first: work.user.firstName, last: work.user.lastName },
    title: work.course.title,
    subtitle: '',
    text: work.text ?? '',
    at: work.submittedAt,
    order: state === 'reviewed' ? (work.reviewedAt ?? work.createdAt) : work.createdAt,
    state,
    canReview: state === 'pending',
    maxScore: 100,
    score: work.score ?? undefined,
    comment: work.comment ?? undefined,
    fileName: work.fileName ?? undefined,
    decision: work.status === 'new' ? undefined : work.status,
  }));
}

/** Oldest waiting work first (it has waited longest); reviewed works newest first. */
export function sortReviewRows(rows: ReviewRow[], state: ReviewState): ReviewRow[] {
  const sign = state === 'pending' ? 1 : -1;
  const place = (row: ReviewRow) => Date.parse(row.order ?? row.at);
  return [...rows].sort((a, b) => sign * (place(a) - place(b)) || a.key.localeCompare(b.key));
}

export function filterReviewRows(rows: ReviewRow[], filters: ReviewFilters): ReviewRow[] {
  const needle = filters.search.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.source !== 'all' && row.source !== filters.source) return false;
    if (!needle) return true;
    return `${row.person} ${row.title} ${row.subtitle} ${row.text}`.toLowerCase().includes(needle);
  });
}

export function excerpt(text: string, limit = 160): string {
  const flat = text.replace(/\s+/gu, ' ').trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1).trimEnd()}…` : flat;
}

/** Whole days since a work was submitted (never negative). */
export function waitingDays(at: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(at)) / 86_400_000));
}
