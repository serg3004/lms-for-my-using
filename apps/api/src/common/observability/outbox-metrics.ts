import { Counter, Gauge } from 'prom-client';

import { metricsRegistry } from './metrics.js';

/**
 * PR 604: transactional outbox. The two gauges are read from the table when Prometheus scrapes (`collect`), so they show the
 * real state in every process that serves `/metrics`. `OutboxService` registers the reader; before that they stay empty.
 */
export type OutboxMetricsReader = () => Promise<{ pending: number; dead: number; oldestAgeSeconds: number } | null>;
let readOutboxMetrics: OutboxMetricsReader | null = null;
export function setOutboxMetricsReader(reader: OutboxMetricsReader | null): void {
  readOutboxMetrics = reader;
}

new Gauge({
  name: 'lms_outbox_pending_events',
  help: 'Outbox events written but not yet handed to the background queue.',
  registers: [metricsRegistry],
  async collect() {
    const state = await readOutboxMetrics?.();
    if (state) this.set(state.pending);
  },
});

new Gauge({
  name: 'lms_outbox_oldest_pending_age_seconds',
  help: 'Age of the oldest outbox event that is still pending; 0 when nothing waits.',
  registers: [metricsRegistry],
  async collect() {
    const state = await readOutboxMetrics?.();
    if (state) this.set(state.oldestAgeSeconds);
  },
});

new Gauge({
  name: 'lms_outbox_dead_events',
  help: 'Outbox events set aside after the last attempt; each one waits for a person.',
  registers: [metricsRegistry],
  async collect() {
    const state = await readOutboxMetrics?.();
    if (state) this.set(state.dead);
  },
});

export const outboxPublishErrors = new Counter({
  name: 'lms_outbox_publish_errors_total',
  help: 'Outbox polls that failed; the events stay pending and are retried.',
  registers: [metricsRegistry],
});
