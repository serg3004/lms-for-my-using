import { describe, expect, it } from 'vitest';

import { assessmentFeedbackSchema, cleanFeedbackAnswers, feedbackFormSchema, type FeedbackForm } from './feedback-form.js';

let counter = 0;
/** A valid id without node types: the shared package builds its specs without them. */
const randomUUID = () => `54400000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

const stars = randomUUID(), scale = randomUUID(), yes = randomUUID(), pick = randomUUID(), many = randomUUID(), text = randomUUID();
const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
const form: FeedbackForm = feedbackFormSchema.parse({
  questions: [
    { id: stars, type: 'stars', text: 'Rate the test', required: true },
    { id: scale, type: 'scale', text: 'Difficulty', max: 10 },
    { id: yes, type: 'yes_no', text: 'Clear?' },
    { id: pick, type: 'choice', text: 'Length', options: [{ id: a, text: 'Short' }, { id: b, text: 'Long' }] },
    { id: many, type: 'choice', text: 'Topics', multiple: true, options: [{ id: a, text: 'A' }, { id: b, text: 'B' }, { id: c, text: 'C' }] },
    { id: text, type: 'text', text: 'What to improve?' },
  ],
});

describe('feedback form', () => {
  it('fills the defaults and rejects duplicate ids, too few options and more than twenty questions', () => {
    expect(form).toMatchObject({ title: '', thanks: '', required: false });
    expect(feedbackFormSchema.safeParse({ questions: [form.questions[0], form.questions[0]] }).success).toBe(false);
    expect(feedbackFormSchema.safeParse({ questions: [{ id: pick, type: 'choice', text: 'x', options: [{ id: a, text: 'only' }] }] }).success).toBe(false);
    expect(feedbackFormSchema.safeParse({ questions: [{ id: pick, type: 'choice', text: 'x', options: [{ id: a, text: 'one' }, { id: a, text: 'two' }] }] }).success).toBe(false);
    const many20 = Array.from({ length: 21 }, () => ({ id: randomUUID(), type: 'text', text: 'q' }));
    expect(feedbackFormSchema.safeParse({ questions: many20 }).success).toBe(false);
    expect(feedbackFormSchema.safeParse({ questions: many20.slice(0, 20) }).success).toBe(true);
    expect(feedbackFormSchema.safeParse({ questions: [{ id: scale, type: 'scale', text: 'x', max: 7 }] }).success).toBe(false);
  });

  it('needs a question when the form is switched on and nothing when it is off', () => {
    expect(assessmentFeedbackSchema.safeParse({ ...form, enabled: true }).success).toBe(true);
    expect(assessmentFeedbackSchema.safeParse({ enabled: true, questions: [] }).success).toBe(false);
    expect(assessmentFeedbackSchema.safeParse({ enabled: false, questions: [] }).success).toBe(true);
  });

  it('keeps valid answers and drops an empty text', () => {
    expect(cleanFeedbackAnswers(form, { [stars]: 4, [scale]: 10, [yes]: false, [pick]: a, [many]: [a, c], [text]: '  Shorter  ' }))
      .toEqual({ [stars]: 4, [scale]: 10, [yes]: false, [pick]: a, [many]: [a, c], [text]: 'Shorter' });
    expect(cleanFeedbackAnswers(form, { [stars]: 5, [text]: '   ' })).toEqual({ [stars]: 5 });
  });

  it('rejects an answer that does not fit its question', () => {
    for (const answers of [
      { [stars]: 6 }, { [stars]: 0 }, { [stars]: 2.5 }, { [stars]: 5, [scale]: 11 }, { [stars]: 5, [yes]: 1 },
      { [stars]: 5, [pick]: randomUUID() }, { [stars]: 5, [pick]: [a, b] }, { [stars]: 5, [many]: [a, a] },
      { [stars]: 5, [text]: 7 }, { [stars]: 5, [randomUUID()]: 3 },
    ]) expect(cleanFeedbackAnswers(form, answers)).toBeNull();
  });

  it('needs the answer to a required question', () => {
    expect(cleanFeedbackAnswers(form, {})).toBeNull();
    expect(cleanFeedbackAnswers(form, { [text]: 'only a text' })).toBeNull();
  });
});
