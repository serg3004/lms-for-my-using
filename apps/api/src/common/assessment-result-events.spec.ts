import { attemptToEvents } from './assessment-result-events.js';

const at = (minute: number) => new Date(Date.UTC(2026, 10, 29, 10, minute));
const attempt = { id: 'a1', assessmentId: 't1', userId: 'u1', status: 'completed' as const, score: 7, maxScore: 10, percentage: 70, passed: true, startedAt: at(0), completedAt: at(9) };
const answers = [
  { questionId: 'q2', isCorrect: false, score: 0, reviewPending: false, createdAt: at(5) },
  { questionId: 'q1', isCorrect: true, score: 7, reviewPending: false, createdAt: at(5) },
];

describe('neutral result events (PR 543)', () => {
  it('lists the start, every answer in order and the finish with score and status', () => {
    const events = attemptToEvents(attempt, answers);
    expect(events.map((event) => event.type)).toEqual(['attempt_started', 'question_answered', 'question_answered', 'attempt_completed']);
    expect(events.filter((event) => event.type === 'question_answered').map((event) => event.type === 'question_answered' && event.questionId)).toEqual(['q1', 'q2']);
    expect(events.at(-1)).toMatchObject({ type: 'attempt_completed', score: 7, maxScore: 10, percentage: 70, status: 'passed', at: at(9).toISOString() });
  });

  it('reports a failed verdict, a survey without a verdict, and a pending review without one', () => {
    expect(attemptToEvents({ ...attempt, passed: false }, []).at(-1)).toMatchObject({ status: 'failed' });
    expect(attemptToEvents(attempt, [], true).at(-1)).toMatchObject({ status: 'completed' });
    expect(attemptToEvents({ ...attempt, status: 'pending_review' }, []).at(-1)).toMatchObject({ status: 'pending_review' });
    const pending = attemptToEvents(attempt, [{ questionId: 'q3', isCorrect: false, score: 0, reviewPending: true, createdAt: at(4) }]);
    expect(pending[1]).toMatchObject({ type: 'question_answered', correct: null, reviewPending: true });
  });

  it('has no completion event while the attempt is still in progress', () => {
    const events = attemptToEvents({ ...attempt, status: 'in_progress', completedAt: null }, answers);
    expect(events.map((event) => event.type)).toEqual(['attempt_started', 'question_answered', 'question_answered']);
  });
});
