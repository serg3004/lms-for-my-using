import type { FailureReason, QuarantineReason } from './background-jobs.types.js';

/** A job that can never succeed by retrying. It is set aside at once for a person to look at. */
export class QuarantinedJobError extends Error {
  constructor(readonly reason: QuarantineReason) {
    super(`quarantine:${reason}`);
    this.name = 'QuarantinedJobError';
  }
}

const TIMEOUT_PREFIX = 'job_timeout:';

/** The words a person may see about a failure: never the error text, which can carry data of another organization. */
export function failureReason(message: string): FailureReason {
  if (message.startsWith('quarantine:')) return message.slice('quarantine:'.length) as QuarantineReason;
  return message.startsWith(TIMEOUT_PREFIX) ? 'timeout' : 'error';
}

/**
 * Fails the attempt when the handler takes too long, so that it is retried and becomes visible. The abandoned work is not
 * stopped: every handler is safe to run again (see the job contract in docs/contracts/areas/notifications-delivery.md).
 */
export function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${TIMEOUT_PREFIX}${timeoutMs}`)), timeoutMs);
  });
  return Promise.race([work, expired]).finally(() => clearTimeout(timer));
}
