import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';

import { gradeAssessmentAnswers } from '../../common/assessment-grading.js';
import { askedAndCarried, carriedData, notCarried, readCarried, timedAnswer, withCarried } from './assessment-attempt-extras.js';
import { assertDraftAnswer } from './assessment-draft-answer.js';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const choice = (n: number) => ({ id: id(n), type: 'single_choice' as const, points: 1, definition: null, scoringMode: 'all_or_nothing' as const,
  options: [{ id: id(n + 4), isCorrect: true }, { id: id(9), isCorrect: false }] });
const questions = [choice(1), choice(2), choice(3)];
const right = (n: number) => ({ questionId: id(n), selectedOptionId: id(n + 4) });
const scope = { organizationId: 'org', assessmentId: 'test', userId: 'user', placementId: null, longreadRevisionId: null };
const row = (n: number, selectedOptionId = id(n + 4)) => ({ questionId: id(n), selectedOptionId, selectedOptionIds: null, response: null });
const transaction = (previous: unknown) => ({ assessmentAttempt: { findFirst: jest.fn().mockResolvedValue(previous) } }) as never;

const picture = JSON.stringify({ kind: 'file', fileId: '00000000-0000-4000-8000-000000000001.png', caption: '', alt: '' });
const typed = (definition: unknown, type: string) => ({ id: id(1), type: type as never, points: 4, definition, scoringMode: 'all_or_nothing' as const, options: [] });

describe('retaking only the mistakes', () => {
  it('carries the answers that are still right for the questions as they are now', async () => {
    const previous = { passed: false, answers: [row(1), row(2, id(9)), row(7)] };
    await expect(carriedData(transaction(previous), scope, questions, { retakeMistakesOnly: true })).resolves.toEqual({ carriedAnswers: [right(1)] });
  });

  it('carries nothing without the setting, without a failed attempt or when nothing would be left to ask', async () => {
    const failed = { passed: false, answers: [row(1), row(2), row(3)] };
    await expect(carriedData(transaction(failed), scope, questions, {})).resolves.toEqual({});
    await expect(carriedData(transaction(null), scope, questions, { retakeMistakesOnly: true })).resolves.toEqual({});
    await expect(carriedData(transaction({ passed: true, answers: [row(1)] }), scope, questions, { retakeMistakesOnly: true })).resolves.toEqual({});
    await expect(carriedData(transaction(failed), scope, questions, { retakeMistakesOnly: true })).resolves.toEqual({});
  });

  it('does not ask a carried question again and keeps its answer in the result', () => {
    const carried = readCarried([right(1)]);
    expect(notCarried(questions, carried).map((question) => question.id)).toEqual([id(2), id(3)]);
    expect(notCarried(questions, [])).toBe(questions);
    expect(withCarried(carried, [{ questionId: id(1), selectedOptionId: id(9) }, right(2)])).toEqual([right(1), right(2)]);
    expect(askedAndCarried(questions, [questions[1]!], carried).map((question) => question.id)).toEqual([id(1), id(2)]);
    expect(readCarried(null)).toEqual([]);
  });
});

describe('the time of one question', () => {
  const policy = { questionSeconds: 30 };

  it('takes an answer in time and keeps a late one as no answer', () => {
    expect(timedAnswer(policy, new Date(), right(1))).toEqual(right(1));
    expect(timedAnswer(policy, new Date(Date.now() - 41_000), right(1))).toEqual({ questionId: id(1), timedOut: true });
    expect(timedAnswer(policy, null, { questionId: id(1), timedOut: true })).toEqual({ questionId: id(1), timedOut: true });
  });

  it('needs the question to have been opened and a test that limits the time', () => {
    expect(() => timedAnswer(policy, null, right(1))).toThrow(BadRequestException);
    expect(() => timedAnswer({}, new Date(), { questionId: id(1), timedOut: true })).toThrow(BadRequestException);
    expect(timedAnswer({}, null, right(1))).toEqual(right(1));
  });

  it('scores a question without an answer in time as wrong', () => {
    expect(gradeAssessmentAnswers([questions[0]!], [{ questionId: id(1), timedOut: true }]))
      .toEqual([{ questionId: id(1), timedOut: true, isCorrect: false, score: 0 }]);
  });
});

describe('a place on a picture and a number', () => {
  const zone = { id: 'z', shape: 'rect', x: 10, y: 10, width: 20, height: 20 };
  const hotspot = typed({ type: 'hotspot', background: picture, zones: [zone] }, 'hotspot');
  const numeric = typed({ type: 'numeric', answer: 0.3, tolerance: 0 }, 'numeric');
  const grade = (question: ReturnType<typeof typed>, response: unknown) => gradeAssessmentAnswers([question], [{ questionId: id(1), response: response as never }])[0]!;

  it('is right inside a zone and outside it wrong', () => {
    expect(grade(hotspot, { type: 'hotspot', point: { x: 15, y: 29 } })).toMatchObject({ isCorrect: true, score: 4 });
    expect(grade(hotspot, { type: 'hotspot', point: { x: 50, y: 29 } })).toMatchObject({ isCorrect: false, score: 0 });
  });

  it('forgives the rounding of fractions and takes the allowed difference', () => {
    expect(grade(numeric, { type: 'numeric', value: 0.1 + 0.2 })).toMatchObject({ isCorrect: true, score: 4 });
    expect(grade(numeric, { type: 'numeric', value: 0.31 })).toMatchObject({ isCorrect: false });
    const loose = typed({ type: 'numeric', answer: 100, tolerance: 5, unit: 'mm' }, 'numeric');
    expect(grade(loose, { type: 'numeric', value: 105 })).toMatchObject({ isCorrect: true });
    expect(grade(loose, { type: 'numeric', value: 106 })).toMatchObject({ isCorrect: false });
  });
});

describe('an unfinished answer kept during the test', () => {
  const sort = typed({ type: 'card_sort', categories: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], cards: [{ id: 'c', text: 'C' }, { id: 'd', text: 'D' }],
    correctPlacements: [{ cardId: 'c', categoryId: 'a' }, { cardId: 'd', categoryId: 'b' }] }, 'card_sort');
  const keep = (placements: { cardId: string; categoryId: string }[]) =>
    () => assertDraftAnswer(sort, { questionId: id(1), response: { type: 'card_sort', placements } }, false, false);

  it('takes a part of the answer but not things the question does not have', () => {
    expect(keep([{ cardId: 'c', categoryId: 'b' }])).not.toThrow();
    expect(keep([{ cardId: 'x', categoryId: 'a' }])).toThrow('Invalid card sort draft');
    expect(keep([{ cardId: 'c', categoryId: 'a' }, { cardId: 'c', categoryId: 'b' }])).toThrow(BadRequestException);
  });

  it('checks a whole answer of another kind as the test would', () => {
    expect(() => assertDraftAnswer(questions[0]!, right(1), false, false)).not.toThrow();
    expect(() => assertDraftAnswer(questions[0]!, { questionId: id(1), selectedOptionId: id(8) }, false, false)).toThrow(BadRequestException);
  });
});
