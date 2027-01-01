import type { Prisma } from '@prisma/client';
import { jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service.js';
import type { BackgroundJobsService } from '../background-jobs/public.js';
import { metricsRegistry } from '../../common/observability/metrics.js';
import { outboxPublishErrors } from '../../common/observability/outbox-metrics.js';
import { OutboxService } from './outbox.service.js';

type StoredEvent = {
  id: string; topic: string; payload: Prisma.JsonObject; created_at: Date; publishedAt: Date | null;
  attempts?: number; nextAttemptAt?: Date | null; deadAt?: Date | null;
};

function createHarness() {
  const events: StoredEvent[] = [];
  let failUpdateOnce = false;
  const enqueue = jest.fn(async () => ({ id: 'job-id', deduplicated: false }));
  const transaction = {
    outboxEvent: {
      create: jest.fn(async ({ data }: { data: { topic: string; payload: Prisma.JsonObject } }) => {
        events.push({ id: `event-${events.length + 1}`, ...data, created_at: new Date(), publishedAt: null });
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<StoredEvent> }) => {
        const event = events.find(({ id }) => id === where.id);
        if (data.attempts !== undefined) { Object.assign(event!, data); return; }
        if (failUpdateOnce) {
          failUpdateOnce = false;
          throw new Error('simulated crash after enqueue');
        }
        if (event) event.publishedAt = new Date();
      }),
    },
    $queryRaw: jest.fn(async () => events
      .filter(({ publishedAt, deadAt, nextAttemptAt }) => publishedAt === null && !deadAt && (!nextAttemptAt || nextAttemptAt <= new Date()))
      .map(({ id, topic, payload, created_at, attempts }) => ({ id, topic, payload, created_at, attempts }))
      .slice(0, 1)),
  };
  const prisma = {
    $transaction: jest.fn(async (callback: (client: typeof transaction) => Promise<unknown>) => {
      const snapshot = events.map((event) => ({ ...event }));
      try {
        return await callback(transaction);
      } catch (error) {
        events.splice(0, events.length, ...snapshot);
        throw error;
      }
    }),
    outboxEvent: {
      count: jest.fn(async ({ where }: { where: { deadAt: null | object } }) => events
        .filter(({ publishedAt, deadAt }) => publishedAt === null && Boolean(deadAt) === (where.deadAt !== null)).length),
      findFirst: jest.fn(async () => {
        const event = events.find(({ publishedAt }) => publishedAt === null);
        return event ? { createdAt: event.created_at } : null;
      }),
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
  };
  const getOperationalStatus = jest.fn(async () => ({ status: 'ok' as 'ok' | 'disabled' }));
  const service = new OutboxService(
    prisma as unknown as PrismaService,
    { enqueue, getOperationalStatus } as unknown as BackgroundJobsService,
  );
  return { service, events, enqueue, getOperationalStatus, crashAfterEnqueue: () => { failUpdateOnce = true; } };
}

describe('OutboxService', () => {
  it('writes a business mutation and its event through the same transaction client', async () => {
    const { service, events } = createHarness();
    let mutationApplied = false;

    await service.runInTransaction(async (_transaction, emit) => {
      mutationApplied = true;
      await emit({ topic: 'certificate.issue', payload: { certificateId: 'certificate-1' } });
    });

    expect(mutationApplied).toBe(true);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ topic: 'certificate.issue', publishedAt: null });
  });

  it('does not retain an event when its business transaction rolls back', async () => {
    const { service, events } = createHarness();

    await expect(service.runInTransaction(async (_transaction, emit) => {
      await emit({ topic: 'course.publish', payload: { courseId: 'course-1' } });
      throw new Error('business mutation failed');
    })).rejects.toThrow('business mutation failed');

    expect(events).toHaveLength(0);
  });

  it('retries safely with the event id after a crash between enqueue and acknowledgement', async () => {
    const { service, enqueue, crashAfterEnqueue } = createHarness();
    await service.runInTransaction(async (_transaction, emit) => {
      await emit({ topic: 'report.generate', payload: { reportId: 'report-1' } });
    });
    crashAfterEnqueue();

    await expect(service.publishBatch()).rejects.toThrow('simulated crash after enqueue');
    await expect(service.publishBatch()).resolves.toBe(1);

    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(enqueue.mock.calls[0]?.[2]).toEqual({ idempotencyKey: 'outbox:event-1' });
    expect(enqueue.mock.calls[1]?.[2]).toEqual({ idempotencyKey: 'outbox:event-1' });
  });

  it('reports the pending event count and oldest-event lag', async () => {
    const { service } = createHarness();
    await service.runInTransaction(async (_transaction, emit) => {
      await emit({ topic: 'email.send', payload: { messageId: 'message-1' } });
    });

    const metrics = await service.getMetrics(new Date(Date.now() + 2_000));

    expect(metrics.unpublishedCount).toBe(1);
    expect(metrics.oldestUnpublishedAt).toBeInstanceOf(Date);
    expect(metrics.lagMilliseconds).toBeGreaterThanOrEqual(2_000);
  });

  describe('an event the queue refuses (stage 28.20)', () => {
    const emitTwo = async (service: OutboxService) => service.runInTransaction(async (_transaction, emit) => {
      await emit({ topic: 'poison', payload: {} });
      await emit({ topic: 'healthy', payload: {} });
    });

    it('waits longer on its own while the events behind it are handed over', async () => {
      const { service, events, enqueue } = createHarness();
      await emitTwo(service);
      enqueue.mockRejectedValueOnce(new Error('payload refused'));

      await expect(service.publishBatch()).resolves.toBe(1);

      expect(events[0]).toMatchObject({ publishedAt: null, attempts: 1 });
      expect(events[0]!.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now());
      expect(events[0]!.deadAt).toBeUndefined();
      expect(events[1]!.publishedAt).toBeInstanceOf(Date);
    });

    it('is set aside after the last attempt and counted separately', async () => {
      const { service, events, enqueue } = createHarness();
      await emitTwo(service);
      events[0]!.attempts = 9;
      enqueue.mockRejectedValueOnce(new Error('payload refused'));

      await service.publishBatch();

      expect(events[0]!.deadAt).toBeInstanceOf(Date);
      await expect(service.getMetrics()).resolves.toMatchObject({ unpublishedCount: 0, deadCount: 1 });
    });

    it('spends no attempt while the queue itself is down', async () => {
      const { service, events, enqueue, getOperationalStatus } = createHarness();
      await emitTwo(service);
      enqueue.mockRejectedValueOnce(new Error('connection refused'));
      getOperationalStatus.mockRejectedValueOnce(new Error('connection refused'));

      await expect(service.publishBatch()).rejects.toThrow('connection refused');

      expect(events[0]!.attempts).toBeUndefined();
      expect(events[1]!.publishedAt).toBeNull();
    });
  });

  describe('metrics (PR 604)', () => {
    const scrape = async (name: string) => (await metricsRegistry.getSingleMetric(name)!.get()).values[0]?.value;

    it('reports the pending count and the age of the oldest pending event at scrape time, and drops them with the service', async () => {
      const { service, events } = createHarness();
      await service.onApplicationBootstrap();
      await service.runInTransaction(async (_transaction, emit) => { await emit({ topic: 'a', payload: {} }); });
      await service.runInTransaction(async (_transaction, emit) => { await emit({ topic: 'b', payload: {} }); });
      events[0]!.created_at = new Date(Date.now() - 90_000);

      expect(await scrape('lms_outbox_pending_events')).toBe(2);
      expect(await scrape('lms_outbox_oldest_pending_age_seconds')).toBeGreaterThanOrEqual(90);

      await service.publishBatch();
      expect(await scrape('lms_outbox_pending_events')).toBe(0);
      expect(await scrape('lms_outbox_oldest_pending_age_seconds')).toBe(0);
      await service.onModuleDestroy();
    });

    it('counts a failed poll and leaves the events pending', async () => {
      const { service } = createHarness();
      const before = (await outboxPublishErrors.get()).values[0]?.value ?? 0;
      jest.spyOn(service, 'publishBatch').mockRejectedValueOnce(new Error('database down'));
      await (service as unknown as { poll(): Promise<void> }).poll();
      expect((await outboxPublishErrors.get()).values[0]?.value).toBe(before + 1);
    });
  });
});
