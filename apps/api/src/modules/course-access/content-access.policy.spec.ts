import { ExecutionContext, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { jest } from '@jest/globals';

import { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';
import { ContentAccessGuard, ContentRead } from './content-access.guard.js';
import { ContentAccessPolicy } from './content-access.policy.js';
import { CourseAccessPolicy } from './course-access.policy.js';

// Plan 28.19: what the one access check reads from the database for each kind of content. The decisions themselves are
// walked in content-access.rules.spec.ts, the two-organization cases in content-access.database.spec.ts.
const organizationId = '11111111-1111-4111-8111-111111111111';
const courseId = '33333333-3333-4333-8333-333333333333';
const id = '44444444-4444-4444-8444-444444444444';

const person = (roles: CurrentUser['roles']) => ({ id: '22222222-2222-4222-8222-222222222222', organizationId, roles }) as CurrentUser;
const learner = person(['learner']);
const course = (status = 'published') => ({ id: courseId, status, deletedAt: null });
const lesson = (status = 'published') => ({ status, deletedAt: null });
const folder = (accessRoles: string[]) => ({ id: 'folder', parentId: null, createdBy: 'somebody', visibleToStaff: false, accessRoles, sharedUserIds: [] });

function policyOver(rows: { course?: unknown; lesson?: unknown; material?: unknown; folders?: unknown[] }, hidden: string[] = []) {
  const found = (row: unknown) => ({ findFirst: jest.fn(async () => row ?? null) });
  const prisma = {
    course: found(rows.course), lesson: found(rows.lesson), courseMaterial: found(rows.material),
    libraryFolder: { findMany: jest.fn(async () => rows.folders ?? []) },
  };
  const courseAccess = { hiddenCourseIds: jest.fn(async () => hidden) };
  return { prisma, policy: new ContentAccessPolicy(prisma as unknown as PrismaService, courseAccess as unknown as CourseAccessPolicy) };
}

const refusal = async (attempt: Promise<void>) => {
  await expect(attempt).rejects.toBeInstanceOf(NotFoundException);
  await expect(attempt).rejects.toMatchObject({ response: { error: { details: [{ code: 'content_unavailable' }] } } });
};

describe('ContentAccessPolicy', () => {
  it('leaves the staff to their own rules', async () => {
    const { policy, prisma } = policyOver({});
    await expect(policy.assertReadable('lesson', id, person(['instructor']))).resolves.toBeUndefined();
    expect(prisma.lesson.findFirst).not.toHaveBeenCalled();
  });

  it('opens a published course and refuses a draft, a narrowed and a missing one with one answer', async () => {
    await expect(policyOver({ course: course() }).policy.assertReadable('course', courseId, learner)).resolves.toBeUndefined();
    await refusal(policyOver({ course: course('draft') }).policy.assertReadable('course', courseId, learner));
    await refusal(policyOver({ course: course() }, [courseId]).policy.assertReadable('course', courseId, learner));
    await refusal(policyOver({}).policy.assertReadable('course', courseId, learner));
  });

  it('asks for a lesson inside the own organization and refuses a draft of it', async () => {
    const open = policyOver({ lesson: { ...lesson(), course: course() } });
    await expect(open.policy.assertReadable('lesson', id, learner)).resolves.toBeUndefined();
    expect(open.prisma.lesson.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id, organizationId, deletedAt: null } }));
    await refusal(policyOver({ lesson: { ...lesson('draft'), course: course() } }).policy.assertReadable('lesson', id, learner));
    await refusal(policyOver({}).policy.assertReadable('lesson', id, learner));
  });

  it('reads a file by any open place it is attached to', async () => {
    const attached = { folderId: null, course: course('draft'), lesson: null, links: [{ course: course(), lesson: lesson() }] };
    await expect(policyOver({ material: attached }).policy.assertReadable('material', id, learner)).resolves.toBeUndefined();
    await refusal(policyOver({ material: { ...attached, links: [] } }).policy.assertReadable('material', id, learner));
    await refusal(policyOver({}).policy.assertReadable('material', id, learner));
  });

  it('reads a file attached nowhere only when its folder is open to the person', async () => {
    const loose = { folderId: 'folder', course: null, lesson: null, links: [] };
    await expect(policyOver({ material: { ...loose, folderId: null } }).policy.assertReadable('material', id, learner)).resolves.toBeUndefined();
    await expect(policyOver({ material: loose, folders: [folder(['learner'])] }).policy.assertReadable('material', id, learner)).resolves.toBeUndefined();
    await refusal(policyOver({ material: loose, folders: [folder(['manager'])] }).policy.assertReadable('material', id, learner));
  });
});

describe('ContentAccessGuard', () => {
  class Route {
    @ContentRead('lesson', 'lessonId')
    read() {}
    plain() {}
  }
  const call = (handler: () => void, request: object) => ({ getHandler: () => handler, switchToHttp: () => ({ getRequest: () => request }) }) as unknown as ExecutionContext;

  it('asks the policy about the id of the address', async () => {
    const assertReadable = jest.fn(async () => undefined);
    const guard = new ContentAccessGuard(new Reflector(), { assertReadable } as unknown as ContentAccessPolicy);
    await expect(guard.canActivate(call(Route.prototype.read, { params: { lessonId: id }, currentUser: learner }))).resolves.toBe(true);
    expect(assertReadable).toHaveBeenCalledWith('lesson', id, learner);
  });

  it('asks nothing of an unmarked route, without a person or for an id of a wrong shape', async () => {
    const assertReadable = jest.fn(async () => undefined);
    const guard = new ContentAccessGuard(new Reflector(), { assertReadable } as unknown as ContentAccessPolicy);
    await guard.canActivate(call(Route.prototype.plain, { params: { lessonId: id }, currentUser: learner }));
    await guard.canActivate(call(Route.prototype.read, { params: { lessonId: id } }));
    await guard.canActivate(call(Route.prototype.read, { params: { lessonId: 'new' }, currentUser: learner }));
    expect(assertReadable).not.toHaveBeenCalled();
  });
});
