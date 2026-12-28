import { BadRequestException } from '@nestjs/common';

import { assertGameGoesOn, gameMarks, gameQuestions } from './assessment-game.js';

const question = (id: string) => ({ id, type: 'single_choice' as const, points: 1, definition: null, scoringMode: 'all_or_nothing' as const,
  options: [{ id: `${id}-right`, isCorrect: true }, { id: `${id}-wrong`, isCorrect: false }] });
const questions = ['a', 'b', 'c', 'd'].map(question) as never as Parameters<typeof gameMarks>[1];
const answer = (id: string, right: boolean) => ({ questionId: id, selectedOptionId: `${id}-${right ? 'right' : 'wrong'}` });
const game = { gameMode: true, incorrectAnswer: 'immediate' as const };
const lost = [answer('a', false), answer('b', false), answer('c', false)];

describe('the game mode of a test', () => {
  it('marks every given answer', () => {
    expect(gameMarks(game, questions, [answer('a', true), answer('b', false)])).toEqual({ a: true, b: false });
  });

  it('takes no new answer after three mistakes, but repeats a given one', () => {
    expect(() => assertGameGoesOn(game, questions, lost, false)).toThrow(BadRequestException);
    expect(() => assertGameGoesOn(game, questions, lost, true)).not.toThrow();
    expect(() => assertGameGoesOn(game, questions, lost.slice(1), false)).not.toThrow();
  });

  it('lets a lost game finish with the answered questions only', () => {
    expect(gameQuestions(game, questions, lost).map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(gameQuestions(game, questions, lost.slice(1))).toBe(questions);
    expect(gameQuestions({ incorrectAnswer: 'immediate' }, questions, lost)).toBe(questions);
  });
});
