import type { FailureReason } from '../background-jobs/public.js';

export type JobSource = 'queue' | 'outbox';

export type ProblemJob = {
  source: JobSource;
  id: string;
  name: string;
  reason: FailureReason | 'not_queued';
  attempts: number;
  failedAt: Date | null;
  requestId: string | null;
};
