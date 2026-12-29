import { jest } from '@jest/globals';
import type { Prisma } from '@prisma/client';

import { openRemediations, openTestRemediations, testRemedialSchema, type MistakeSource } from './remediation.js';

/** A write whose arguments the test reads afterwards. */
const saved = <T>(value: T) => jest.fn<(args: unknown) => Promise<T>>().mockResolvedValue(value);

const ORG = '11111111-1111-4111-8111-111111111111';
const LESSON = '22222222-2222-4222-8222-222222222222';
const TOPIC_LESSON = '33333333-3333-4333-8333-333333333333';
const source: MistakeSource = { organizationId: ORG, userId: 'user', sourceId: 'attempt', assessmentId: 'test', recheck: true };

function client(overrides: { made?: number; completed?: boolean; remedial?: unknown; wrong?: unknown[] } = {}) {
  const tx = {
    longread: { findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((id) => ({ id, title: `Lesson ${id}` }))) },
    remediation: { createMany: jest.fn(async () => ({ count: overrides.made ?? 1 })) },
    longreadAssignment: { upsert: saved({}) },
    longreadReading: {
      findFirst: jest.fn(async () => (overrides.completed ? { id: 'reading', score: 100, completedAt: new Date('2026-01-01T00:00:00Z'), longreadRevision: { number: 2 } } : null)),
      update: saved({}),
    },
    longreadProgressReset: { create: saved({}) },
    notification: { create: saved({}) },
    assessment: { findFirst: jest.fn(async () => ({ remedial: overrides.remedial ?? null })) },
    assessmentAttemptAnswer: { findMany: jest.fn(async () => overrides.wrong ?? []) },
  };
  return { tx, db: tx as unknown as Prisma.TransactionClient };
}

const now = new Date('2026-03-01T00:00:00Z');

describe('a lesson after a mistake (plan 28.11, 1)', () => {
  it('assigns the lesson once, with a due date and a notice', async () => {
    const { tx, db } = client();
    await expect(openRemediations(db, source, [LESSON, LESSON, null], 3, now)).resolves.toBe(1);
    expect(tx.longreadAssignment.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: { organizationId: ORG, userId: 'user', longreadId: LESSON, dueAt: new Date('2026-03-04T00:00:00Z'), source: 'remedial' },
    }));
    expect(tx.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ type: 'remedial_assigned', link: `/learn/longreads/${LESSON}` }) });
    expect(tx.longreadReading.update).not.toHaveBeenCalled();
  });

  it('opens a finished lesson again and keeps the old result in the history', async () => {
    const { tx, db } = client({ completed: true });
    await openRemediations(db, source, [LESSON], 7, now);
    expect(tx.longreadProgressReset.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      previous: { status: 'completed', score: 100, completedAt: '2026-01-01T00:00:00.000Z', version: 2 },
    }) });
    expect(tx.longreadReading.update).toHaveBeenCalledWith({ where: { id: 'reading' }, data: expect.objectContaining({ status: 'in_progress', longreadRevisionId: null }) });
  });

  it('does nothing without a lesson and nothing twice for the same mistake', async () => {
    const empty = client();
    await expect(openRemediations(empty.db, source, [null, undefined], 7, now)).resolves.toBe(0);
    expect(empty.tx.longread.findMany).not.toHaveBeenCalled();
    const again = client({ made: 0 });
    await expect(openRemediations(again.db, source, [LESSON], 7, now)).resolves.toBe(0);
    expect(again.tx.longreadAssignment.upsert).not.toHaveBeenCalled();
    expect(again.tx.notification.create).not.toHaveBeenCalled();
  });

  const who = { organizationId: ORG, userId: 'user', assessmentId: 'test' };

  it('takes the lesson of the topic answered wrong, and the lesson of the test for the rest', async () => {
    const { tx, db } = client({
      remedial: { longreadId: LESSON, topics: { Safety: TOPIC_LESSON } },
      wrong: [{ frozenQuestion: { question: { topic: 'Safety' } } }, { frozenQuestion: { question: { topic: 'Other' } } }],
    });
    await expect(openTestRemediations(db, who, 'attempt', false)).resolves.toBe(2);
    expect(tx.longread.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: { in: [TOPIC_LESSON, LESSON] } }) }));
  });

  it('takes the lesson of the test when nothing is known about the wrong answers, and nothing when no lesson is set', async () => {
    const whole = client({ remedial: { longreadId: LESSON, topics: { Safety: TOPIC_LESSON } } });
    await expect(openTestRemediations(whole.db, who, 'attempt', false)).resolves.toBe(1);
    await expect(openTestRemediations(client().db, who, 'attempt', false)).resolves.toBe(0);
  });

  it('gives nothing after a passed, a trial or an in-longread attempt', async () => {
    const { db } = client({ remedial: { longreadId: LESSON } });
    await expect(openTestRemediations(db, who, 'attempt', true)).resolves.toBe(0);
    await expect(openTestRemediations(db, { ...who, countsTowardResults: false }, 'attempt', false)).resolves.toBe(0);
    await expect(openTestRemediations(db, { ...who, longreadRevisionId: 'revision' }, 'attempt', false)).resolves.toBe(0);
  });

  it('fills the unset parts of the setting', () => {
    expect(testRemedialSchema.parse({})).toEqual({ longreadId: null, topics: {}, dueDays: 7, recheck: true });
  });
});
