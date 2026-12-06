import { describe, expect, it } from 'vitest';
import { ApiClientError } from '../../shared/apiClient.js';
import { rejectionProblem, retryable, uploadProblem } from './problem.js';

describe('why a longread file did not upload or open (PR 634)', () => {
  it('names the reason the API recorded on a rejected file', () => {
    expect(rejectionProblem('scanner_not_configured')).toBe('scannerMissing');
    expect(rejectionProblem('scanner_dispatch_failed')).toBe('scannerDown');
    expect(rejectionProblem('scan_timeout')).toBe('scanTimeout');
    expect(rejectionProblem('invalid_file_content')).toBe('badContent');
    expect(rejectionProblem('builtin_executable')).toBe('executable');
    expect(rejectionProblem('upload_aborted')).toBe('uploadFailed');
    expect(rejectionProblem(null)).toBe('rejected');
  });
  it('takes the scanner\'s own words (clamscan output) for an infected file', () => {
    expect(rejectionProblem('Win.Test.EICAR_HDB-1 FOUND')).toBe('infected');
  });
  it('tells a scanner that is not set up from one that is down, and an unreachable storage from a refusal', () => {
    expect(uploadProblem(new ApiClientError('Malware scanner is not configured', 503))).toBe('scannerMissing');
    expect(uploadProblem(new ApiClientError('Malware scan could not be scheduled', 503))).toBe('scannerDown');
    expect(uploadProblem(new ApiClientError('Upload part failed', 0))).toBe('storage');
    expect(uploadProblem(new ApiClientError('Bad request', 400))).toBe('uploadFailed');
    expect(uploadProblem(new Error('x'))).toBe('uploadFailed');
  });
  it('offers "Retry" only where uploading again can help', () => {
    expect(['scannerDown', 'scanTimeout', 'storage', 'uploadFailed'].every((problem) => retryable(problem as never))).toBe(true);
    expect(['scannerMissing', 'infected', 'badContent', 'executable'].some((problem) => retryable(problem as never))).toBe(false);
  });
});
