import { describe, expect, it } from 'vitest';

import { changeKind, checkedFeedback, cloneForm, emptyFeedback, kindOf, moved, newQuestion, starterForm } from './feedbackModel.js';

describe('feedback form model', () => {
  it('builds each kind and reads it back', () => {
    for (const kind of ['stars', 'scale5', 'scale10', 'yes_no', 'choice', 'text'] as const) expect(kindOf(newQuestion(kind, 'x'))).toBe(kind);
    expect(newQuestion('choice')).toMatchObject({ type: 'choice', options: [expect.anything(), expect.anything()] });
  });

  it('keeps the id, the text and the required mark when the kind changes', () => {
    const question = newQuestion('stars', 'Rate', true);
    expect(changeKind(question, 'scale10')).toMatchObject({ id: question.id, text: 'Rate', required: true, type: 'scale', max: 10 });
    expect(changeKind(question, 'choice')).toMatchObject({ id: question.id, type: 'choice' });
  });

  it('copies a form with new ids', () => {
    const form = starterForm((key) => key);
    const copy = cloneForm({ ...form, questions: [...form.questions, newQuestion('choice', 'pick')] });
    expect(copy.questions.map(({ text }) => text)).toEqual(form.questions.map(({ text }) => text).concat('pick'));
    const ids = new Set(form.questions.map(({ id }) => id));
    expect(copy.questions.some(({ id }) => ids.has(id))).toBe(false);
  });

  it('accepts a form only when it is complete', () => {
    expect(checkedFeedback(emptyFeedback())).not.toBeNull();
    expect(checkedFeedback({ ...emptyFeedback(), enabled: true })).toBeNull();
    expect(checkedFeedback({ ...emptyFeedback(), enabled: true, questions: [newQuestion('text', '')] })).toBeNull();
    expect(checkedFeedback({ ...emptyFeedback(), enabled: true, questions: [newQuestion('choice', 'pick')] })).toBeNull();
    expect(checkedFeedback({ ...emptyFeedback(), enabled: true, questions: [newQuestion('text', 'What?')] })).not.toBeNull();
  });

  it('moves an item and stops at the ends', () => {
    expect(moved([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moved([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(moved([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });
});
