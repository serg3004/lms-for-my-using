import { describe, expect, it } from 'vitest';

import { gameState, readyToSubmit } from './game.js';

const questions = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
const checked = (marks: boolean[]) => Object.fromEntries(marks.map((isCorrect, index) => [questions[index]!.id, { answer: { questionId: questions[index]!.id }, isCorrect }]));
const policy = { gameMode: true, incorrectAnswer: 'immediate' as const };

describe('the game of a test', () => {
  it('takes a life for a mistake and counts right answers in a row', () => {
    expect(gameState(policy, questions, checked([false, true, true]))).toEqual({ lives: 2, combo: 2, over: false });
    expect(gameState(policy, questions, checked([true, false, false, false]))).toEqual({ lives: 0, combo: 0, over: true });
    expect(gameState({ incorrectAnswer: 'immediate' }, questions, {})).toBeNull();
  });

  it('lets a lost game be handed in, an unfinished one not', () => {
    const lost = gameState(policy, questions, checked([false, false, false]));
    expect(readyToSubmit(lost, true, questions, checked([false, false, false]), 3)).toBe(true);
    expect(readyToSubmit(null, true, questions, checked([true]), 1)).toBe(false);
    expect(readyToSubmit(null, false, questions, {}, 5)).toBe(true);
    expect(readyToSubmit(null, true, questions, {}, 5)).toBe(false);
  });
});
