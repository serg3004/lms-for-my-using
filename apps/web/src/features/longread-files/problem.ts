import { ApiClientError } from '../../shared/apiClient.js';

/** PR 634: why a longread file did not upload or did not open, so each cause gets its own hint instead of one "unavailable". */
export type FileProblem = 'scannerMissing' | 'scannerDown' | 'infected' | 'scanTimeout' | 'badContent' | 'badType' | 'executable' | 'storage' | 'uploadFailed' | 'rejected';

/** The reason the API recorded on a rejected file (`scanReason`). */
export function rejectionProblem(reason: string | null | undefined): FileProblem {
  // The scanner's own words come through as the reason, e.g. "Eicar-Signature FOUND" (clamscan output).
  if (reason && /\bFOUND\b/.test(reason)) return 'infected';
  switch (reason) {
    case 'scanner_not_configured': return 'scannerMissing';
    case 'scanner_dispatch_failed': return 'scannerDown';
    case 'scan_infected': return 'infected';
    case 'scan_timeout': return 'scanTimeout';
    case 'invalid_file_content': return 'badContent';
    case 'builtin_executable': return 'executable';
    case 'upload_failed': case 'upload_aborted': return 'uploadFailed';
    default: return 'rejected';
  }
}

/** An error thrown while uploading: 503 comes from the scanner, status 0 means the browser could not reach the API or the storage address. */
export function uploadProblem(error: unknown): FileProblem {
  if (!(error instanceof ApiClientError)) return 'uploadFailed';
  if (error.status === 503) return /not configured/i.test(error.message) ? 'scannerMissing' : 'scannerDown';
  if (error.status === 0) return 'storage';
  if (error.status === 400) return /does not match|unsafe/i.test(error.message) ? 'badContent' : /not allowed|extension/i.test(error.message) ? 'badType' : 'uploadFailed';
  return 'uploadFailed';
}

/** Problems that go away by uploading again; the others need a change by an administrator or another file. */
export const retryable = (problem: FileProblem) => ['scannerDown', 'scanTimeout', 'storage', 'uploadFailed'].includes(problem);
