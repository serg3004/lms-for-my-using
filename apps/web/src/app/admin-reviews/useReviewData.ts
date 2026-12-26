import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { searchChecklistReviewQueue } from '../../shared/api/checklists.js';
import type { PaginatedResponse } from '../../shared/api/types.js';
import { guestLabel } from '../../shared/guestLabel.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { assessmentRows, checklistRows, fullName, sortReviewRows, workRows, type AssessmentReviewAnswer, type ReviewRow, type ReviewState, type WorkItem } from './model.js';

export type ReviewData = { pending: ReviewRow[]; reviewed: ReviewRow[]; partial: boolean };
type AnswersPage = { answers: AssessmentReviewAnswer[]; next: string | null };
type Person = { id: string; firstName: string; lastName: string | null };

/** Up to four pages of 50 answers: enough for a review desk, and the screen says when a source is cut off. */
async function loadAnswers(status: ReviewState, signal: AbortSignal): Promise<AssessmentReviewAnswer[]> {
  const all: AssessmentReviewAnswer[] = [];
  let after: string | null = null;
  for (let page = 0; page < 4; page += 1) {
    const query = new URLSearchParams({ status });
    if (after) query.set('after', after);
    const result: AnswersPage = await apiRequest<AnswersPage>(`/assessment-reviews?${query}`, { signal });
    all.push(...result.answers);
    if (!result.next) break;
    after = result.next;
  }
  return all;
}

async function loadWorks(status: ReviewState, signal: AbortSignal): Promise<WorkItem[]> {
  const result = await apiRequest<{ items: WorkItem[] }>(`/work-submissions?status=${status}`, { signal });
  return result.items ?? [];
}

/** A source the role cannot read leaves its part of the list empty; `onFail` marks the list as partial. */
async function optional<T>(load: () => Promise<T>, fallback: T, onFail: () => void): Promise<T> {
  try {
    return await load();
  } catch {
    onFail();
    return fallback;
  }
}

async function loadSide(state: ReviewState, signal: AbortSignal, fail: () => void) {
  const [works, answers, lists] = await Promise.all([
    optional(() => loadWorks(state, signal), [], fail),
    optional(() => loadAnswers(state, signal), [], fail),
    optional(() => searchChecklistReviewQueue({ assignment: 'all', status: state === 'pending' ? 'submitted' : 'completed', pageSize: 100 }), null, fail),
  ]);
  return { works, answers, lists: lists?.items ?? [] };
}

export function useReviewData() {
  const { t } = useTranslation();
  return useAsyncData<ReviewData>(
    async (signal) => {
      let partial = false;
      const fail = () => { partial = true; };
      const [pending, reviewed, users] = await Promise.all([
        loadSide('pending', signal, fail),
        loadSide('reviewed', signal, fail),
        optional(() => apiRequest<PaginatedResponse<Person>>('/users?pageSize=200', { signal }), null, () => undefined),
      ]);
      const names = new Map((users?.items ?? []).map((user) => [user.id, fullName(user)] as const));
      const guest = guestLabel(t, null);
      const rows = (side: typeof pending, state: ReviewState) => sortReviewRows([...workRows(side.works, state), ...assessmentRows(side.answers, state), ...checklistRows(side.lists, state, names, guest)], state);
      return { pending: rows(pending, 'pending'), reviewed: rows(reviewed, 'reviewed'), partial };
    },
    [t],
    {
      unauthenticated: t('admin.reviews.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.reviews.loadError', 'Unable to load the works to check.'),
    },
  );
}
