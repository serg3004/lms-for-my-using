// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { TFunction } from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, values?: { count?: number }) => (values?.count === undefined ? key : `${key}:${values.count}`) }) }));
const api = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../../shared/apiClient.js', () => ({ apiRequest: api.apiRequest }));

import { correctAnswerText, ownAnswerText } from '../../features/longread-exercises/answer-text.js';
import { exerciseAnswerComplete } from '../../features/longread-exercises/QuestionResponseFields.js';
import { parseNumber } from '../../features/longread-exercises/NumericQuestion.js';
import type { AttemptAnswerResult } from '../../shared/api/types.js';
import { buildAssessmentAnswers, isQuestionAnswered, TIMED_OUT, type QuestionWithOptions } from './model.js';
import { topicResults } from './topics.js';
import { useTestWatch } from './watch.js';

const t = ((key: string) => key) as unknown as TFunction;
const numeric = { id: 'n', type: 'numeric', options: [], definition: { type: 'numeric', unit: 'mm' } } as unknown as QuestionWithOptions;
const answer = (value: Partial<AttemptAnswerResult>) => ({ question: {}, ...value }) as AttemptAnswerResult;

describe('a number and a place as answers', () => {
  it('reads a number with a point or a comma and nothing else', () => {
    expect([parseNumber('2,5'), parseNumber(' -1 000.25 '), parseNumber('.5')]).toEqual([2.5, -1000.25, 0.5]);
    expect(Number.isNaN(parseNumber('2,'.concat('x')))).toBe(true);
    expect(Number.isNaN(parseNumber('-'))).toBe(true);
  });

  it('is answered only with a whole number, and by any tapped place', () => {
    expect(isQuestionAnswered(numeric, { type: 'numeric', value: Number.NaN })).toBe(false);
    expect(isQuestionAnswered(numeric, { type: 'numeric', value: 3 })).toBe(true);
    expect(exerciseAnswerComplete({ id: 'h', type: 'hotspot', options: [], definition: { type: 'hotspot', background: '' } } as never,
      { questionId: 'h', response: { type: 'hotspot', point: { x: 1, y: 2 } } })).toBe(true);
  });

  it('sends a question whose time ran out as such', () => {
    expect(isQuestionAnswered(numeric, TIMED_OUT)).toBe(true);
    expect(buildAssessmentAnswers([numeric], { n: TIMED_OUT })).toEqual([{ questionId: 'n', timedOut: true }]);
  });

  it('tells the given and the right answer in words', () => {
    expect(ownAnswerText(answer({ timedOut: true }), t)).toBe('longreadExercises.timedOut');
    expect(ownAnswerText(answer({ response: { type: 'numeric', value: 4 }, question: { definition: { type: 'numeric', unit: 'mm' } } as never }), t)).toBe('4 mm');
    expect(ownAnswerText(answer({ response: { type: 'hotspot', point: { x: 1, y: 2 } } }), t)).toBe('longreadExercises.hotspotMarked');
    const right = (definition: unknown) => correctAnswerText({ options: [] }, { correctDefinition: definition as never }, t);
    expect(right({ type: 'numeric', answer: 10, tolerance: 2, unit: 'mm' })).toBe('10 ± 2 mm');
    expect(right({ type: 'numeric', answer: 10, tolerance: 0 })).toBe('10');
    expect(right({ type: 'hotspot' })).toBe('longreadExercises.hotspotRight');
    expect(right({ type: 'true_false', correctAnswer: false })).toBe('longreadExercises.false');
  });
});

describe('results by topic', () => {
  it('sums up the named topics, the weakest first', () => {
    expect(topicResults([
      { topic: 'Касса', right: true }, { topic: 'Касса', right: true }, { topic: ' Склад ', right: false }, { topic: 'Склад', right: true }, { topic: null, right: false },
    ])).toEqual([
      { topic: 'Склад', right: 1, total: 2, weak: true },
      { topic: 'Касса', right: 2, total: 2, weak: false },
    ]);
  });
});

describe('the clock and the leave counter of a test', () => {
  let root: ReturnType<typeof createRoot>;
  let container: HTMLDivElement;
  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  function Harness({ onTimeout, preview = false }: { onTimeout: (question: { id: string }) => void; preview?: boolean }) {
    return useTestWatch({
      loadState: { status: 'loaded', data: { assessment: { mode: 'graded', policy: { questionSeconds: 5, trackPageLeaves: true } }, startedAttempt: { carriedCount: 2 } } },
      submit: 'idle', started: true, locked: true, question: { id: 'q' }, recorded: {}, attemptId: 'attempt', preview, onTimeout,
    });
  }

  it('counts down the time the server gives and then hands the question in once', async () => {
    api.apiRequest.mockResolvedValue({ secondsLeft: 3 });
    const onTimeout = vi.fn();
    await act(async () => { root.render(<Harness onTimeout={onTimeout} />); });
    expect(api.apiRequest).toHaveBeenCalledWith('/attempts/attempt/question', { method: 'POST' });
    expect(container.textContent).toContain('assessments.watch.questionTime:3');
    expect(container.textContent).toContain('assessments.watch.carried:2');
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(onTimeout).toHaveBeenCalledWith({ id: 'q' });
  });

  it('writes down one return to the page', async () => {
    api.apiRequest.mockResolvedValue({ secondsLeft: 5 });
    await act(async () => { root.render(<Harness onTimeout={() => undefined} />); });
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    visibility.mockReturnValue('visible');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
    expect(api.apiRequest.mock.calls.filter(([path]) => String(path).endsWith('page-leave'))).toEqual([
      ['/attempts/attempt/page-leave', { method: 'POST', body: JSON.stringify({ awaySeconds: 2 }) }],
    ]);
    expect(container.textContent).toContain('assessments.watch.leaves:1');
    visibility.mockRestore();
  });

  it('asks nothing of the server in a preview', async () => {
    await act(async () => { root.render(<Harness preview onTimeout={() => undefined} />); });
    expect(container.textContent).toContain('assessments.watch.questionTime:5');
    expect(api.apiRequest).not.toHaveBeenCalled();
  });
});
