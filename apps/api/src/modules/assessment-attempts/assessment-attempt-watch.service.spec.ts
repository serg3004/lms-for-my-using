import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import { AssessmentAttemptWatchService } from './assessment-attempt-watch.service.js';

function service(attempt: unknown) {
  const assessmentAttempt = { findFirst: jest.fn().mockResolvedValue(attempt), updateMany: jest.fn().mockResolvedValue({ count: 1 }) };
  return { assessmentAttempt, watch: new AssessmentAttemptWatchService({ assessmentAttempt } as never) };
}
const running = (policy: unknown, questionStartedAt: Date | null = null) => ({ id: 'attempt', questionStartedAt, assessment: { policy } });
const now = new Date('2026-12-29T10:00:00Z');

describe('watching a running test', () => {
  it('starts the time of a question when it is first shown', async () => {
    const { watch, assessmentAttempt } = service(running({ questionSeconds: 30 }));
    await expect(watch.openQuestion('attempt', 'user', 'org', now)).resolves.toEqual({ secondsLeft: 30 });
    expect(assessmentAttempt.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { questionStartedAt: now } }));
  });

  it('does not give the time back after a reload', async () => {
    const { watch, assessmentAttempt } = service(running({ questionSeconds: 30 }, new Date(now.getTime() - 12_000)));
    await expect(watch.openQuestion('attempt', 'user', 'org', now)).resolves.toEqual({ secondsLeft: 18 });
    expect(assessmentAttempt.updateMany).not.toHaveBeenCalled();
  });

  it('refuses a test without time per question and an attempt that is not running', async () => {
    await expect(service(running({})).watch.openQuestion('attempt', 'user', 'org')).rejects.toThrow(BadRequestException);
    await expect(service(null).watch.pageLeft('attempt', 'user', 'org', 3)).rejects.toThrow(NotFoundException);
  });

  it('writes down leaving the page only when the test says so', async () => {
    const quiet = service(running({}));
    await expect(quiet.watch.pageLeft('attempt', 'user', 'org', 7)).resolves.toEqual({ recorded: false });
    expect(quiet.assessmentAttempt.updateMany).not.toHaveBeenCalled();
    const tracked = service(running({ trackPageLeaves: true }));
    await expect(tracked.watch.pageLeft('attempt', 'user', 'org', 7)).resolves.toEqual({ recorded: true });
    expect(tracked.assessmentAttempt.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { pageLeaves: { increment: 1 }, awaySeconds: { increment: 7 } } }));
  });
});
