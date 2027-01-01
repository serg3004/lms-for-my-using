import { describe, expect, it } from 'vitest';

import type { ChecklistItemSummary, ChecklistScoringMode } from '../../shared/api/types.js';
import {
  checklistResultToAnswer,
  getRequiredChecklistProgress,
  hasChecklistAnswer,
  isChecklistAnswerComplete,
  isChecklistRequirementSatisfied,
} from './checklistCompletion.js';

const item = (overrides: Partial<ChecklistItemSummary> = {}): ChecklistItemSummary => ({
  id: 'item-1',
  checklistId: 'checklist-1',
  order: 0,
  text: 'Check the equipment',
  points: 10,
  isRequired: true,
  photoRequired: false,
  ...overrides,
});

const result = (overrides: Record<string, unknown> = {}) => ({
  id: 'result-1',
  itemId: 'item-1',
  checked: true,
  scaleLevel: null,
  points: 10,
  photoUrl: null,
  photoFileName: null,
  comment: null,
  reviewStatus: 'pending' as const,
  reviewComment: null,
  reviewedBy: null,
  reviewedAt: null,
  ...overrides,
});

describe('checklist completion helpers', () => {
  it.each<ChecklistScoringMode>(['sum_points', 'all_required'])('requires checked=true for %s answers', (mode) => {
    expect(hasChecklistAnswer(mode, { checked: false })).toBe(false);
    expect(hasChecklistAnswer(mode, { checked: true })).toBe(true);
  });

  it('requires a selected scale level for scale answers', () => {
    expect(hasChecklistAnswer('scale', { scaleLevel: null })).toBe(false);
    expect(hasChecklistAnswer('scale', { scaleLevel: 0 })).toBe(true);
  });

  it('allows an optional item to be skipped but enforces evidence once it is answered', () => {
    const optionalPhoto = item({ isRequired: false, photoRequired: true });

    expect(isChecklistRequirementSatisfied(optionalPhoto, 'sum_points', undefined)).toBe(true);
    expect(isChecklistRequirementSatisfied(optionalPhoto, 'sum_points', { checked: true, hasPhoto: false })).toBe(false);
    expect(isChecklistRequirementSatisfied(optionalPhoto, 'sum_points', { checked: true, hasPhoto: true })).toBe(true);
  });

  it('does not complete a required photo item until evidence is attached', () => {
    const requiredPhoto = item({ photoRequired: true });

    expect(isChecklistAnswerComplete(requiredPhoto, 'sum_points', { checked: true, hasPhoto: false })).toBe(false);
    expect(isChecklistAnswerComplete(requiredPhoto, 'sum_points', { checked: true, hasPhoto: true })).toBe(true);
  });

  it('counts only completed required items in learner progress', () => {
    const items = [
      item({ id: 'required-photo', photoRequired: true }),
      item({ id: 'required-plain', order: 1 }),
      item({ id: 'optional', order: 2, isRequired: false }),
    ];
    const results = [
      result({ id: 'r1', itemId: 'required-photo', photoFileName: null }),
      result({ id: 'r2', itemId: 'required-plain' }),
      result({ id: 'r3', itemId: 'optional' }),
    ];

    expect(getRequiredChecklistProgress(items, results, 'sum_points')).toEqual({
      completedRequired: 1,
      requiredCount: 2,
    });
  });
});


describe('per-criterion scale completion (PR 358)', () => {
  const criterion = item({ scale: { id: 's', name: 'Yes/No', levels: [{ value: 1, label: 'No', score: 0 }, { value: 2, label: 'Yes', score: 100 }] } });
  it.each<ChecklistScoringMode>(['sum_points', 'all_required', 'scale'])('counts a zero-point selection as answered in %s', (mode) => {
    expect(isChecklistAnswerComplete(criterion, mode, { scaleLevel: 1, checked: false })).toBe(true);
    expect(isChecklistAnswerComplete(criterion, mode, { scaleLevel: 99, checked: true })).toBe(false);
    expect(isChecklistAnswerComplete(criterion, mode, { checked: true })).toBe(false);
    expect(isChecklistAnswerComplete({ ...criterion, photoRequired: true }, mode, { scaleLevel: 1 })).toBe(false);
    expect(isChecklistAnswerComplete({ ...criterion, photoRequired: true }, mode, { scaleLevel: 1, hasPhoto: true })).toBe(true);
  });
});

describe('PR 510: a voice recording stands in for a required explanation', () => {
  const item = { isRequired: true, photoRequired: false, scale: null, noteRule: 'always', noteRequired: true } as never;
  it('counts the answer as complete only with a comment or a recording', () => {
    expect(isChecklistAnswerComplete(item, 'all_required', { checked: true, comment: '' })).toBe(false);
    expect(isChecklistAnswerComplete(item, 'all_required', { checked: true, comment: '', hasVoice: true })).toBe(true);
  });
  it('hasVoice is carried by checklistResultToAnswer', () => {
    expect(checklistResultToAnswer({ itemId: 'i', checked: true } as never, true)?.hasVoice).toBe(true);
    expect(checklistResultToAnswer({ itemId: 'i', checked: true } as never)?.hasVoice).toBeUndefined();
  });
});
