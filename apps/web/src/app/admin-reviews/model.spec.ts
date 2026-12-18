import { describe, expect, it } from 'vitest';
import type { ChecklistInstanceSummary } from '../../shared/api/types.js';
import { assessmentRows, checklistRows, EMPTY_REVIEW_FILTERS, excerpt, filterReviewRows, sortReviewRows, waitingDays } from './model.js';

const answer = (id: string, dueAt: string, extra = {}) => ({
  id, employee: { firstName: 'Анна', lastName: 'Ким' }, assessment: 'Охрана труда', question: 'Опишите порядок эвакуации', response: 'Выхожу по плану', dueAt, maxScore: 5, canReview: true, ...extra,
});
const instance = (id: string, userId: string, extra: Partial<ChecklistInstanceSummary> = {}) => ({
  id, userId, submittedAt: '2026-12-10T10:00:00.000Z', completedAt: null, updatedAt: '2026-12-10T10:00:00.000Z', passed: null, percentage: null,
  checklist: { title: 'Открытие смены' }, results: [], ...extra,
}) as unknown as ChecklistInstanceSummary;

describe('review rows', () => {
  it('merges both sources into one list and sorts the oldest waiting first', () => {
    const rows = [
      ...assessmentRows([answer('a1', '2026-12-12T00:00:00.000Z')], 'pending'),
      ...checklistRows([instance('c1', 'u1')], 'pending', new Map([['u1', 'Иван Петров']]), 'Гость'),
    ];
    const sorted = sortReviewRows(rows, 'pending');
    expect(sorted.map((row) => row.key)).toEqual(['checklist:c1', 'assessment:a1']);
    expect(sorted[0]).toMatchObject({ person: 'Иван Петров', title: 'Открытие смены', canReview: true });
  });

  it('shows reviewed works newest first and cannot review them again', () => {
    const rows = assessmentRows([answer('a1', '2026-12-01T00:00:00.000Z', { reviewedAt: '2026-12-05T00:00:00.000Z', score: 4 }), answer('a2', '2026-12-01T00:00:00.000Z', { reviewedAt: '2026-12-09T00:00:00.000Z', score: 5 })], 'reviewed');
    expect(sortReviewRows(rows, 'reviewed').map((row) => row.id)).toEqual(['a2', 'a1']);
    expect(rows.every((row) => !row.canReview)).toBe(true);
  });

  it('names a guest pass by its label and an unknown person as empty', () => {
    const rows = checklistRows([instance('c1', 'svc', { isGuest: true, guestName: null }), instance('c2', 'nobody')], 'pending', new Map(), 'Гость');
    expect(rows.map((row) => row.person)).toEqual(['Гость', '']);
  });

  it('filters by source and by words in the person, title or answer', () => {
    const rows = [
      ...assessmentRows([answer('a1', '2026-12-12T00:00:00.000Z')], 'pending'),
      ...checklistRows([instance('c1', 'u1')], 'pending', new Map([['u1', 'Иван Петров']]), 'Гость'),
    ];
    expect(filterReviewRows(rows, { source: 'checklist', search: '' })).toHaveLength(1);
    expect(filterReviewRows(rows, { ...EMPTY_REVIEW_FILTERS, search: 'эвакуации' })).toHaveLength(1);
    expect(filterReviewRows(rows, { ...EMPTY_REVIEW_FILTERS, search: 'иван' })).toHaveLength(1);
    expect(filterReviewRows(rows, { ...EMPTY_REVIEW_FILTERS, search: 'нет такого' })).toHaveLength(0);
  });

  it('cuts a long answer and counts waiting days', () => {
    expect(excerpt('a'.repeat(300), 20)).toHaveLength(20);
    expect(excerpt('  коротко\n\nи ясно ')).toBe('коротко и ясно');
    expect(waitingDays('2026-12-10T00:00:00.000Z', Date.parse('2026-12-13T12:00:00.000Z'))).toBe(3);
    expect(waitingDays('2026-12-20T00:00:00.000Z', Date.parse('2026-12-13T12:00:00.000Z'))).toBe(0);
  });
});
