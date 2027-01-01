export type BackgroundJobData = Record<string, unknown>;

export type BackgroundJob = {
  id: string;
  name: string;
  data: BackgroundJobData;
  attemptsMade: number;
  /** Payload version; jobs queued before versions existed have none and count as 1. */
  version?: number;
  telemetryContext?: { requestId: string };
};

export type EnqueueBackgroundJobOptions = {
  idempotencyKey: string;
  version?: number;
  attempts?: number;
  backoffMs?: number;
  telemetryContext?: { requestId: string };
};

export type RecurringBackgroundJobOptions = {
  schedulerId: string;
  everyMs: number;
  attempts?: number;
  backoffMs?: number;
};

export type BackgroundJobHandler = (job: BackgroundJob) => Promise<void | BackgroundJobData>;
export type EnqueuedBackgroundJob = {
  id: string;
  deduplicated: boolean;
};

export type BackgroundJobResult = {
  data: BackgroundJobData;
  state: 'pending' | 'failed' | 'completed';
  result?: unknown;
  /** After this moment the result is no longer handed out. */
  expiresAt?: Date;
};

/** What producers and workers of different releases have to agree on, per job name. */
export type JobContract = {
  /** Payload version this release writes. Default 1. */
  version?: number;
  /** Oldest payload version this release still reads. Default 1. */
  oldestVersion?: number;
  /** An attempt that runs longer fails and is retried. Default 5 minutes. */
  timeoutMs?: number;
  /** Attempts and first pause when the caller does not say: 5 and 1 second. */
  attempts?: number;
  backoffMs?: number;
};

export type QuarantineReason = 'unknown_job' | 'unsupported_version' | 'malformed_payload';
export type FailureReason = QuarantineReason | 'timeout' | 'error';

export type FailedBackgroundJob = {
  id: string;
  name: string;
  data: BackgroundJobData;
  attemptsMade: number;
  failedAt: Date | null;
  reason: FailureReason;
  requestId: string | null;
};
