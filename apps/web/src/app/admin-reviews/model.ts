// Stage 27.11: one list of works to check from two sources: free-text test answers and submitted checklists.
import type { ChecklistInstanceSummary } from '../../shared/api/types.js';

type ReviewSource = 'assessment' | 'checklist';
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

export type ReviewRow = {
  key: string;
  source: ReviewSource;
  id: string;
  person: string;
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

/** Oldest waiting work first (it has waited longest); reviewed works newest first. */
export function sortReviewRows(rows: ReviewRow[], state: ReviewState): ReviewRow[] {
  const sign = state === 'pending' ? 1 : -1;
  return [...rows].sort((a, b) => sign * (Date.parse(a.at) - Date.parse(b.at)) || a.key.localeCompare(b.key));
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
