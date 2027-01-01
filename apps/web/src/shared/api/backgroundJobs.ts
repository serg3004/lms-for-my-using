import { apiRequest } from '../apiClient.js';

const path = '/background-jobs';

export type ProblemJob = {
  source: 'queue' | 'outbox';
  id: string;
  name: string;
  reason: 'unknown_job' | 'unsupported_version' | 'malformed_payload' | 'timeout' | 'error' | 'not_queued';
  attempts: number;
  failedAt: string | null;
  requestId: string | null;
};

export type BackgroundJobsOverview = {
  queue: { status: 'ok' | 'disabled' | 'unavailable'; waiting: number; active: number; delayed: number; oldestWaitingSeconds: number };
  outbox: { pending: number; oldestSeconds: number };
  items: ProblemJob[];
};

const jobPath = ({ source, id }: ProblemJob) => `${path}/${source}/${encodeURIComponent(id)}`;

export function getBackgroundJobs() {
  return apiRequest<BackgroundJobsOverview>(path);
}

export function retryBackgroundJob(job: ProblemJob) {
  return apiRequest<{ accepted: true }>(`${jobPath(job)}/retry`, { method: 'POST' });
}

export function discardBackgroundJob(job: ProblemJob) {
  return apiRequest<{ accepted: true }>(jobPath(job), { method: 'DELETE' });
}
