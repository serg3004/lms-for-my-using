import { jest } from '@jest/globals';
import { ConflictException, NotFoundException } from '@nestjs/common';

import type { CurrentUser } from '../auth/public.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import { reviewerScope } from './work-scope.js';
import { acceptWorkSchema, returnWorkSchema, submitWorkSchema } from './work-submissions.schemas.js';
import { WorkSubmissionsService } from './work-submissions.service.js';

const organizationId = '11111111-1111-4111-8111-111111111111';
const actor = (roles: CurrentUser['roles'], id = 'reviewer') => ({ id, organizationId, email: 'r@example.com', roles }) as CurrentUser;
const teamScope = new ManagerTeamScope();

function setup({ claimed = 1, open = null as null | { status: string }, lessonId = 'lesson' as string | null } = {}) {
  const tx = {
    workSubmission: { updateMany: jest.fn(async () => ({ count: claimed })), findUniqueOrThrow: jest.fn(async () => ({ id: 'work' })) },
    progress: { upsert: jest.fn(async () => ({})) },
    notification: { create: jest.fn(async () => ({})) },
  };
  const prisma = {
    lesson: { findFirst: jest.fn(async () => ({ id: 'lesson', type: 'photo', courseId: 'course', title: 'L', course: { title: 'C' } })) },
    workSubmission: { findFirst: jest.fn(async () => (open ?? { courseId: 'course', lessonId, userId: 'learner', course: { title: 'C' } })) },
    $transaction: jest.fn(async (run: (client: typeof tx) => Promise<unknown>) => run(tx)),
  };
  const courseAccess = { hiddenCourseIds: jest.fn(async () => [] as string[]), assertLessonObjectAccess: jest.fn(async () => undefined) };
  const service = new WorkSubmissionsService(prisma as never, teamScope, courseAccess as never, {} as never);
  return { service, prisma, tx };
}

describe('WorkSubmissionsService (stage 28.5)', () => {
  it('limits reviewers: administrator and mentor see the organization, others their team or courses, never their own work', () => {
    expect(reviewerScope(actor(['admin']), teamScope)).not.toHaveProperty('OR');
    expect(reviewerScope(actor(['mentor']), teamScope)).not.toHaveProperty('OR');
    expect(reviewerScope(actor(['admin']), teamScope)).toMatchObject({ organizationId, userId: { not: 'reviewer' } });
    expect((reviewerScope(actor(['manager']), teamScope).OR as unknown[])).toHaveLength(1);
    expect((reviewerScope(actor(['manager', 'instructor']), teamScope).OR as unknown[])).toHaveLength(2);
    expect(reviewerScope(actor(['learner']), teamScope).OR).toEqual([]);
  });

  it('finishes the lesson and tells the learner when a work is accepted', async () => {
    const { service, tx } = setup();
    await service.accept(actor(['admin']), 'work', { score: 90 });
    expect(tx.progress.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: expect.objectContaining({ status: 'completed', score: 90 }) }));
    expect(tx.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 'learner', type: 'work_accepted' }) });
  });

  it('leaves the lesson open when a work is sent back', async () => {
    const { service, tx } = setup();
    await service.sendBack(actor(['mentor']), 'work', { comment: 'Переснимите' });
    expect(tx.progress.upsert).not.toHaveBeenCalled();
    expect(tx.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ type: 'work_returned' }) });
  });

  it('refuses a second verdict and a second work while one waits or is accepted', async () => {
    await expect(setup({ claimed: 0 }).service.accept(actor(['admin']), 'work', { score: 80 })).rejects.toBeInstanceOf(ConflictException);
    await expect(setup({ open: { status: 'new' } }).service.assertMaySubmit(actor(['learner'], 'me'), 'lesson')).rejects.toBeInstanceOf(ConflictException);
    await expect(setup({ open: { status: 'accepted' } }).service.assertMaySubmit(actor(['learner'], 'me'), 'lesson')).rejects.toBeInstanceOf(ConflictException);
  });

  it('answers «not found» for a work out of reach', async () => {
    const { service, prisma } = setup();
    prisma.workSubmission.findFirst.mockResolvedValueOnce(null as never);
    await expect(service.accept(actor(['manager']), 'work', { score: 80 })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('accepts only sane requests', () => {
    expect(() => acceptWorkSchema.parse({ score: 101 })).toThrow();
    expect(() => returnWorkSchema.parse({ verdict: 'x' })).toThrow();
    expect(submitWorkSchema.parse({ lessonId: organizationId, text: '  ok  ' }).text).toBe('ok');
  });
});
