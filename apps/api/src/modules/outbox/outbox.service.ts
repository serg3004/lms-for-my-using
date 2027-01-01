import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { outboxPublishErrors, setOutboxMetricsReader } from '../../common/observability/outbox-metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import { BackgroundJobsService } from '../background-jobs/public.js';
import { outboxOrigin } from './outbox-origin.js';
import type { OutboxEventInput, OutboxMetrics } from './outbox.types.js';

type ClaimedOutboxEvent = {
  id: string;
  topic: string;
  payload: Prisma.JsonValue;
  version?: number;
  attempts?: number;
  correlation_id?: string | null;
  created_at: Date;
};

const DEFAULT_POLL_INTERVAL_MS = 1_000;
const DEFAULT_BATCH_SIZE = 50;
const DEFAULT_RETENTION_HOURS = 24 * 7;
const MAX_PUBLISH_ATTEMPTS = 10;
const FIRST_RETRY_MS = 5_000;
const MAX_RETRY_MS = 15 * 60_000;

@Injectable()
export class OutboxService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OutboxService.name);
  private pollTimer: NodeJS.Timeout | null = null;
  private cleanupTimer: NodeJS.Timeout | null = null;
  private publishing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly backgroundJobs: BackgroundJobsService,
  ) {}

  /** Runs the mutation and all emitted events in one database transaction. */
  runInTransaction<T>(
    operation: (
      transaction: Prisma.TransactionClient,
      emit: (event: OutboxEventInput) => Promise<void>,
    ) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (transaction) => operation(
      transaction,
      async (event) => {
        await transaction.outboxEvent.create({ data: { ...event, ...outboxOrigin() } });
      },
    ));
  }

  async publishBatch(batchSize = DEFAULT_BATCH_SIZE): Promise<number> {
    if (this.publishing) return 0;
    this.publishing = true;
    try {
      let published = 0;
      for (let index = 0; index < batchSize; index++) {
        const step = await this.publishNext();
        if (step === 'empty') break;
        if (step === 'published') published++;
      }
      return published;
    } finally {
      this.publishing = false;
    }
  }

  async getMetrics(now = new Date()): Promise<OutboxMetrics> {
    const pending = { publishedAt: null, deadAt: null };
    const [unpublishedCount, oldest, deadCount] = await Promise.all([
      this.prisma.outboxEvent.count({ where: pending }),
      this.prisma.outboxEvent.findFirst({
        where: pending,
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
      this.prisma.outboxEvent.count({ where: { publishedAt: null, deadAt: { not: null } } }),
    ]);
    const oldestUnpublishedAt = oldest?.createdAt ?? null;
    return {
      unpublishedCount,
      deadCount,
      oldestUnpublishedAt,
      lagMilliseconds: oldestUnpublishedAt ? Math.max(0, now.getTime() - oldestUnpublishedAt.getTime()) : 0,
    };
  }

  async cleanupPublished(retentionHours = DEFAULT_RETENTION_HOURS, now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - retentionHours * 60 * 60 * 1_000);
    const result = await this.prisma.outboxEvent.deleteMany({
      where: { publishedAt: { not: null, lt: cutoff } },
    });
    return result.count;
  }

  /** Events that were set aside after the last attempt, of one organization. */
  listDead(organizationId: string) {
    return this.prisma.outboxEvent.findMany({
      where: { ...this.deadOf(organizationId) },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { id: true, topic: true, attempts: true, deadAt: true, correlationId: true },
    });
  }

  /** Puts a set-aside event back in line; false when it is not one of this organization's. */
  async retryDead(id: string, organizationId: string): Promise<boolean> {
    const { count } = await this.prisma.outboxEvent.updateMany({
      where: { id, ...this.deadOf(organizationId) },
      data: { deadAt: null, nextAttemptAt: null, attempts: 0 },
    });
    return count === 1;
  }

  async discardDead(id: string, organizationId: string): Promise<boolean> {
    const { count } = await this.prisma.outboxEvent.deleteMany({ where: { id, ...this.deadOf(organizationId) } });
    return count === 1;
  }

  private deadOf(organizationId: string): Prisma.OutboxEventWhereInput {
    return { publishedAt: null, deadAt: { not: null }, payload: { path: ['organizationId'], equals: organizationId } };
  }

  /** Every process that serves `/metrics` reports the table's state at scrape time, not only the one that runs the worker. */
  private exposeMetrics(): void {
    setOutboxMetricsReader(async () => {
      try {
        const metrics = await this.getMetrics();
        return { pending: metrics.unpublishedCount, dead: metrics.deadCount, oldestAgeSeconds: metrics.lagMilliseconds / 1_000 };
      } catch (error) {
        this.logger.warn('Outbox metrics could not be read', error);
        return null;
      }
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    this.exposeMetrics();
    if (process.env['BACKGROUND_JOBS_RUN_WORKER'] !== 'true') return;
    const interval = Number(process.env['OUTBOX_POLL_INTERVAL_MS'] ?? DEFAULT_POLL_INTERVAL_MS);
    await this.poll();
    await this.cleanup();
    this.pollTimer = setInterval(() => void this.poll(), interval);
    this.pollTimer.unref();
    this.cleanupTimer = setInterval(() => void this.cleanup(), 60 * 60 * 1_000);
    this.cleanupTimer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    setOutboxMetricsReader(null);
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    while (this.publishing) await new Promise((resolve) => setTimeout(resolve, 10));
  }

  private async publishNext(): Promise<'published' | 'deferred' | 'empty'> {
    return this.prisma.$transaction(async (transaction) => {
      const rows = await transaction.$queryRaw<ClaimedOutboxEvent[]>`
        SELECT id, topic, payload, version, attempts, correlation_id, created_at
        FROM outbox_events
        WHERE published_at IS NULL AND dead_at IS NULL AND (next_attempt_at IS NULL OR next_attempt_at <= now())
        ORDER BY created_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `;
      const event = rows[0];
      if (!event) return 'empty';

      try {
        await this.enqueue(event);
      } catch (error) {
        // With the queue itself down every event would fail: leave them untouched and try the whole batch again later.
        if (!(await this.queueIsUp())) throw error;
        await this.defer(transaction, event, error);
        return 'deferred';
      }
      await transaction.outboxEvent.update({
        where: { id: event.id },
        data: { publishedAt: new Date() },
      });
      return 'published';
    });
  }

  private enqueue(event: ClaimedOutboxEvent) {
    return this.backgroundJobs.enqueue(event.topic, event.payload as Record<string, unknown>, {
      idempotencyKey: `outbox:${event.id}`,
      ...(event.version && event.version > 1 ? { version: event.version } : {}),
      ...(event.correlation_id ? { telemetryContext: { requestId: event.correlation_id } } : {}),
    });
  }

  private async queueIsUp(): Promise<boolean> {
    try {
      return (await this.backgroundJobs.getOperationalStatus()).status === 'ok';
    } catch {
      return false;
    }
  }

  /** This one event waits longer each time, so the events behind it go on. */
  private async defer(transaction: Prisma.TransactionClient, event: ClaimedOutboxEvent, error: unknown): Promise<void> {
    const attempts = (event.attempts ?? 0) + 1;
    const dead = attempts >= MAX_PUBLISH_ATTEMPTS;
    const delay = Math.min(FIRST_RETRY_MS * 2 ** (attempts - 1), MAX_RETRY_MS) * (0.5 + Math.random() / 2);
    await transaction.outboxEvent.update({
      where: { id: event.id },
      data: { attempts, nextAttemptAt: new Date(Date.now() + delay), ...(dead ? { deadAt: new Date() } : {}) },
    });
    outboxPublishErrors.inc();
    this.logger.error({ eventId: event.id, topic: event.topic, attempts, dead }, error instanceof Error ? error.stack : String(error));
  }

  private async poll(): Promise<void> {
    try {
      const published = await this.publishBatch();
      const metrics = await this.getMetrics();
      if (published > 0 || metrics.unpublishedCount > 0) {
        this.logger.log({ published, ...metrics }, 'Transactional outbox poll completed');
      }
    } catch (error) {
      outboxPublishErrors.inc();
      this.logger.error('Transactional outbox poll failed; events remain pending for retry', error);
    }
  }

  private async cleanup(): Promise<void> {
    try {
      const deleted = await this.cleanupPublished();
      if (deleted > 0) this.logger.log({ deleted }, 'Published outbox events cleaned up');
    } catch (error) {
      this.logger.error('Transactional outbox cleanup failed', error);
    }
  }
}
