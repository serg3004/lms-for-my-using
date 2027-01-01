import type {
  BackgroundJob,
  BackgroundJobData,
  BackgroundJobHandler,
  BackgroundJobResult,
  EnqueueBackgroundJobOptions,
  FailedBackgroundJob,
  EnqueuedBackgroundJob,
  RecurringBackgroundJobOptions,
} from './background-jobs.types.js';

export const BACKGROUND_JOB_BACKEND = Symbol('BACKGROUND_JOB_BACKEND');
export type BackgroundJobOperationalStatus = {
  status: 'ok' | 'disabled';
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
  deadLetter: number;
  /** Age of the job that has waited longest for a free worker; 0 when nothing waits. */
  oldestWaitingSeconds?: number;
};
export interface BackgroundJobBackend {
  start(processor: BackgroundJobHandler): Promise<void>;
  enqueue(
    name: string,
    data: BackgroundJobData,
    options: Required<EnqueueBackgroundJobOptions>,
  ): Promise<EnqueuedBackgroundJob>;
  upsertRecurring(
    name: string,
    data: BackgroundJobData,
    options: Required<RecurringBackgroundJobOptions>,
  ): Promise<void>;
  getResult?(name: string, id: string): Promise<BackgroundJobResult | null>;
  getOperationalStatus(): Promise<BackgroundJobOperationalStatus>;
  /** Newest first. Backends without a queue have nothing to list. */
  listFailed?(): Promise<FailedBackgroundJob[]>;
  retry?(id: string): Promise<boolean>;
  discard?(id: string): Promise<boolean>;
  close(): Promise<void>;
}
export function toBackgroundJob(
  id: string | undefined,
  name: string,
  data: BackgroundJobData,
  meta: Pick<BackgroundJob, 'attemptsMade' | 'version' | 'telemetryContext'>,
): BackgroundJob {
  const { attemptsMade, version, telemetryContext } = meta;
  return {
    id: id ?? 'unknown', name, data, attemptsMade,
    ...(version ? { version } : {}),
    ...(telemetryContext ? { telemetryContext } : {}),
  };
}
