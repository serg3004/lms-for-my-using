import type { IncomingMessage, ServerResponse } from 'node:http';

import { HttpException } from '@nestjs/common';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

type NextFunction = () => void;
type HttpRequest = IncomingMessage & { originalUrl?: string };

export const metricsRegistry = new Registry();

collectDefaultMetrics({ prefix: 'lms_', register: metricsRegistry });

export const httpRequests = new Counter({
  name: 'lms_http_requests_total',
  help: 'Completed HTTP requests.',
  labelNames: ['method', 'route', 'status_code'] as const,
  registers: [metricsRegistry],
});

export const httpDuration = new Histogram({
  name: 'lms_http_request_duration_seconds',
  help: 'HTTP request latency. Use histogram_quantile for p95.',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [metricsRegistry],
});

export const redisErrors = new Counter({
  name: 'lms_redis_errors_total',
  help: 'Redis operation failures by bounded component.',
  labelNames: ['component'] as const,
  registers: [metricsRegistry],
});

export const rateLimitRejects = new Counter({
  name: 'lms_rate_limit_rejects_total',
  help: 'Requests rejected by the sensitive-route limiter.',
  labelNames: ['route', 'mode'] as const,
  registers: [metricsRegistry],
});

export const refreshReuse = new Counter({
  name: 'lms_auth_refresh_reuse_total',
  help: 'Invalid refresh attempts, including already consumed token reuse.',
  registers: [metricsRegistry],
});

/** PR 493: account locks, refused attempts during a lock and manual unlocks; no account labels. */
export const loginProtection = new Counter({
  name: 'lms_auth_login_protection_total',
  help: 'Sign-in protection events: locked, blocked, unlocked.',
  labelNames: ['event'] as const,
  registers: [metricsRegistry],
});

export const s3Duration = new Histogram({
  name: 'lms_s3_operation_duration_seconds',
  help: 'S3 operation latency without bucket or object-key labels.',
  labelNames: ['operation', 'outcome'] as const,
  buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30],
  registers: [metricsRegistry],
});

export const s3Errors = new Counter({
  name: 'lms_s3_errors_total',
  help: 'S3 failures by bounded operation name; bucket names and object keys are never labels.',
  labelNames: ['operation'] as const,
  registers: [metricsRegistry],
});

export const queueDepth = new Gauge({
  name: 'lms_queue_depth',
  help: 'Jobs waiting or delayed in the background queue.',
  labelNames: ['queue', 'state'] as const,
  registers: [metricsRegistry],
});

export const jobs = new Counter({
  name: 'lms_background_jobs_total',
  help: 'Background job outcomes by bounded job name.',
  labelNames: ['name', 'outcome'] as const,
  registers: [metricsRegistry],
});

export const passwordResetDeliveryErrors = new Counter({
  name: 'lms_password_reset_delivery_errors_total',
  help: 'Password reset delivery failures by bounded reason. Never labeled with tokens, URLs, or emails.',
  labelNames: ['reason'] as const,
  registers: [metricsRegistry],
});

export const retryExhausted = new Counter({
  name: 'lms_background_job_retry_exhausted_total',
  help: 'Background jobs that exhausted all configured attempts.',
  labelNames: ['name'] as const,
  registers: [metricsRegistry],
});

export const checklistSessionReminderDeliveryErrors = new Counter({
  name: 'lms_checklist_session_reminder_delivery_errors_total',
  help: 'Checklist session reminder email delivery failures by bounded reason. Never labeled with tokens, URLs, or emails.',
  labelNames: ['reason'] as const,
  registers: [metricsRegistry],
});

const ORG_DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30];

export const orgDepartmentTreeQueryDuration = new Histogram({
  name: 'lms_org_department_tree_query_duration_seconds',
  help: 'Organization-tree query latency by bounded operation and outcome.',
  labelNames: ['operation', 'outcome'] as const,
  buckets: ORG_DURATION_BUCKETS,
  registers: [metricsRegistry],
});

export const orgScopeResolutionDuration = new Histogram({
  name: 'lms_org_scope_resolution_duration_seconds',
  help: 'Organization access-scope resolution latency by bounded operation and outcome.',
  labelNames: ['operation', 'outcome'] as const,
  buckets: ORG_DURATION_BUCKETS,
  registers: [metricsRegistry],
});

export const orgLearningTargetResolutionDuration = new Histogram({
  name: 'lms_org_learning_target_resolution_duration_seconds',
  help: 'Learning-target resolution latency by outcome.',
  labelNames: ['outcome'] as const,
  buckets: ORG_DURATION_BUCKETS,
  registers: [metricsRegistry],
});

export const orgReportQueryDuration = new Histogram({
  name: 'lms_org_report_query_duration_seconds',
  help: 'Organization-aware report query latency by bounded report and outcome.',
  labelNames: ['report', 'outcome'] as const,
  buckets: ORG_DURATION_BUCKETS,
  registers: [metricsRegistry],
});

export const orgImportRows = new Counter({
  name: 'lms_org_import_rows_total',
  help: 'Rows accepted or rejected by organization imports.',
  labelNames: ['kind', 'stage', 'outcome'] as const,
  registers: [metricsRegistry],
});

export const orgImportFailures = new Counter({
  name: 'lms_org_import_failures_total',
  help: 'Organization import failures by bounded kind, stage and reason.',
  labelNames: ['kind', 'stage', 'reason'] as const,
  registers: [metricsRegistry],
});

export const orgReparentConflicts = new Counter({
  name: 'lms_org_reparent_conflicts_total',
  help: 'Rejected department reparent operations by bounded reason.',
  labelNames: ['reason'] as const,
  registers: [metricsRegistry],
});

/**
 * PR 604: transactional outbox. The two gauges are read from the table when Prometheus scrapes (`collect`), so they show the
 * real state in every process that serves `/metrics`. `OutboxService` registers the reader; before that they stay empty.
 */
export type OutboxMetricsReader = () => Promise<{ pending: number; oldestAgeSeconds: number } | null>;
let readOutboxMetrics: OutboxMetricsReader | null = null;
export function setOutboxMetricsReader(reader: OutboxMetricsReader | null): void {
  readOutboxMetrics = reader;
}

export const outboxPendingEvents = new Gauge({
  name: 'lms_outbox_pending_events',
  help: 'Outbox events written but not yet handed to the background queue.',
  registers: [metricsRegistry],
  async collect() {
    const state = await readOutboxMetrics?.();
    if (state) this.set(state.pending);
  },
});

export const outboxOldestPendingAge = new Gauge({
  name: 'lms_outbox_oldest_pending_age_seconds',
  help: 'Age of the oldest outbox event that is still pending; 0 when nothing waits.',
  registers: [metricsRegistry],
  async collect() {
    const state = await readOutboxMetrics?.();
    if (state) this.set(state.oldestAgeSeconds);
  },
});

export const outboxPublishErrors = new Counter({
  name: 'lms_outbox_publish_errors_total',
  help: 'Outbox polls that failed; the events stay pending and are retried.',
  registers: [metricsRegistry],
});

/** PR 604: sending a message to a person. Channels and outcomes are fixed words; addresses, chats and texts are never labels. */
export const notificationDeliveries = new Counter({
  name: 'lms_notification_deliveries_total',
  help: 'Messages sent to people by bounded channel (email, telegram) and outcome (sent, failed, skipped).',
  labelNames: ['channel', 'outcome'] as const,
  registers: [metricsRegistry],
});

/** PR 604: what happens to a longread: publish, open a chapter, finish a chapter, save a reader mark. */
export const longreadEvents = new Counter({
  name: 'lms_longread_events_total',
  help: 'Longread operations by bounded event and outcome (ok, rejected for a 4xx answer, error for the rest).',
  labelNames: ['event', 'outcome'] as const,
  registers: [metricsRegistry],
});

/** PR 604: test attempts. `completed` with `error` means the answers could not be checked and recorded. */
export const assessmentAttempts = new Counter({
  name: 'lms_assessment_attempts_total',
  help: 'Test attempts by bounded event (started, completed) and outcome (ok, rejected for a 4xx answer, error for the rest).',
  labelNames: ['event', 'outcome'] as const,
  registers: [metricsRegistry],
});

export const reportBuildDuration = new Histogram({
  name: 'lms_report_build_duration_seconds',
  help: 'Time to build a report, PDF or export by bounded report name and outcome.',
  labelNames: ['report', 'outcome'] as const,
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60],
  registers: [metricsRegistry],
});

/** `rejected`: the caller was refused or sent something wrong (a 4xx answer). `error`: anything else. */
export function outcomeOf(error: unknown): 'rejected' | 'error' {
  return error instanceof HttpException && error.getStatus() < 500 ? 'rejected' : 'error';
}

/** Counts one operation with its outcome. Callers pass fixed words only: never ids, names or texts. */
export async function countOutcome<T>(counter: Counter<'event' | 'outcome'>, event: string, action: () => Promise<T>): Promise<T> {
  try {
    const result = await action();
    counter.inc({ event, outcome: 'ok' });
    return result;
  } catch (error) {
    counter.inc({ event, outcome: outcomeOf(error) });
    throw error;
  }
}

export async function observeReport<T>(report: string, action: () => Promise<T>): Promise<T> {
  const end = reportBuildDuration.startTimer({ report });
  try {
    const result = await action();
    end({ outcome: 'success' });
    return result;
  } catch (error) {
    end({ outcome: 'error' });
    throw error;
  }
}

export function normalizeHttpRoute(url: string): string {
  const path = url.split('?')[0] || '/';
  return path
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi, ':id')
    .replace(/\/\d+(?=\/|$)/g, '/:id')
    .slice(0, 160);
}

export function createHttpMetricsMiddleware() {
  return (request: HttpRequest, response: ServerResponse, next: NextFunction): void => {
    if ((request.originalUrl ?? request.url ?? '').split('?')[0] === '/api/v1/metrics') {
      next();
      return;
    }
    const started = process.hrtime.bigint();
    response.once('finish', () => {
      const labels = {
        method: request.method ?? 'UNKNOWN',
        route: normalizeHttpRoute(request.originalUrl ?? request.url ?? '/'),
        status_code: String(response.statusCode),
      };
      httpRequests.inc(labels);
      httpDuration.observe(labels, Number(process.hrtime.bigint() - started) / 1e9);
    });
    next();
  };
}

export async function observeS3<T>(operation: string, action: () => Promise<T>): Promise<T> {
  const end = s3Duration.startTimer({ operation });
  try {
    const result = await action();
    end({ outcome: 'success' });
    return result;
  } catch (error) {
    end({ outcome: 'error' });
    throw error;
  }
}
