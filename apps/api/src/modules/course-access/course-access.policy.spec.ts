import { NotFoundException } from '@nestjs/common';
import { jest } from '@jest/globals';

import { PrismaService } from '../../database/prisma.service.js';
import { CourseAccessPolicy, CourseScopedUser } from './course-access.policy.js';

const organizationId = '11111111-1111-1111-1111-111111111111';
const instructorId = '22222222-2222-2222-2222-222222222222';
const courseId = '33333333-3333-3333-3333-333333333333';

const user = (roles: CourseScopedUser['roles']): CourseScopedUser => ({ id: instructorId, organizationId, roles });

describe('CourseAccessPolicy', () => {
  it('scopes an instructor, including a user who is also a learner', () => {
    const policy = new CourseAccessPolicy({} as PrismaService);
    expect(policy.isInstructorScoped(user(['instructor']))).toBe(true);
    expect(policy.isInstructorScoped(user(['learner', 'instructor']))).toBe(true);
  });

  it('keeps admin access unrestricted even when admin also has instructor role', async () => {
    const findFirst = jest.fn();
    const policy = new CourseAccessPolicy({ course: { findFirst } } as unknown as PrismaService);
    await expect(policy.assertCourseAccess(courseId, user(['instructor', 'admin']))).resolves.toBeUndefined();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('allows an assigned course and includes tenant ownership in the lookup', async () => {
    const findFirst = jest.fn(async () => ({ id: courseId }));
    const policy = new CourseAccessPolicy({ course: { findFirst } } as unknown as PrismaService);
    await expect(policy.assertCourseAccess(courseId, user(['instructor']))).resolves.toBeUndefined();
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        id: courseId,
        organizationId,
        deletedAt: null,
        instructors: { some: { instructorId, organizationId, deletedAt: null } },
      },
      select: { id: true },
    });
  });

  it('hides a foreign course with the same not-found contract as a missing course', async () => {
    const policy = new CourseAccessPolicy({
      course: { findFirst: async () => null },
    } as unknown as PrismaService);
    await expect(policy.assertCourseAccess(courseId, user(['instructor']))).rejects.toThrow(NotFoundException);
  });

  it('checks resource ownership in a single query joined through its course', async () => {
    const resourceId = '44444444-4444-4444-4444-444444444444';
    const lessonFindFirst = jest.fn(async () => ({ id: resourceId }));
    const courseFindFirst = jest.fn();
    const policy = new CourseAccessPolicy({
      lesson: { findFirst: lessonFindFirst },
      course: { findFirst: courseFindFirst },
    } as unknown as PrismaService);

    await policy.assertResourceAccess('lesson', resourceId, user(['instructor']));

    expect(lessonFindFirst).toHaveBeenCalledWith({
      where: {
        id: resourceId,
        organizationId,
        deletedAt: null,
        course: {
          organizationId,
          deletedAt: null,
          instructors: { some: { instructorId, organizationId, deletedAt: null } },
        },
      },
      select: { id: true },
    });
    expect(courseFindFirst).not.toHaveBeenCalled();
  });

  it('scopes attempts by the course where they were taken', async () => {
    const resourceId = '55555555-5555-5555-5555-555555555555';
    const attemptFindFirst = jest.fn(async () => ({ id: resourceId }));
    const policy = new CourseAccessPolicy({
      assessmentAttempt: { findFirst: attemptFindFirst },
    } as unknown as PrismaService);

    await policy.assertResourceAccess('attempt', resourceId, user(['instructor']));

    expect(attemptFindFirst).toHaveBeenCalledWith({
      where: {
        id: resourceId,
        organizationId,
        deletedAt: null,
        course: {
          organizationId,
          deletedAt: null,
          instructors: { some: { instructorId, organizationId, deletedAt: null } },
        },
      },
      select: { id: true },
    });
  });

  it('joins three levels deep for option resources (via question.assessment.course)', async () => {
    const resourceId = '66666666-6666-6666-6666-666666666666';
    const optionFindFirst = jest.fn(async () => ({ id: resourceId }));
    const policy = new CourseAccessPolicy({
      assessmentAnswerOption: { findFirst: optionFindFirst },
    } as unknown as PrismaService);

    await policy.assertResourceAccess('option', resourceId, user(['instructor']));

    expect(optionFindFirst).toHaveBeenCalledWith({
      where: {
        id: resourceId,
        organizationId,
        deletedAt: null,
        question: {
          assessment: {
            course: {
              organizationId,
              deletedAt: null,
              instructors: { some: { instructorId, organizationId, deletedAt: null } },
            },
          },
        },
      },
      select: { id: true },
    });
  });

  it('rejects a resource that does not resolve to an owned course', async () => {
    const policy = new CourseAccessPolicy({
      lesson: { findFirst: async () => null },
    } as unknown as PrismaService);

    await expect(
      policy.assertResourceAccess('lesson', '44444444-4444-4444-4444-444444444444', user(['instructor'])),
    ).rejects.toThrow(NotFoundException);
  });

  it('creates an ownership assignment for an instructor-created course', async () => {
    const upsert = jest.fn(async () => ({}));
    const policy = new CourseAccessPolicy({ courseInstructor: { upsert } } as unknown as PrismaService);
    await policy.assignInstructor(courseId, user(['instructor']));
    expect(upsert).toHaveBeenCalledWith({
      where: { courseId_instructorId: { courseId, instructorId } },
      create: { courseId, instructorId, organizationId },
      update: { deletedAt: null },
    });
  });

  it('assigns instructor ownership through an explicit transaction client when provided', async () => {
    const defaultUpsert = jest.fn();
    const txUpsert = jest.fn(async () => ({}));
    const policy = new CourseAccessPolicy({ courseInstructor: { upsert: defaultUpsert } } as unknown as PrismaService);

    const tx = { courseInstructor: { upsert: txUpsert } } as unknown as PrismaService;
    await policy.assignInstructor(courseId, user(['instructor']), tx);

    expect(txUpsert).toHaveBeenCalledWith({
      where: { courseId_instructorId: { courseId, instructorId } },
      create: { courseId, instructorId, organizationId },
      update: { deletedAt: null },
    });
    expect(defaultUpsert).not.toHaveBeenCalled();
  });

  it('does nothing for admins assigning themselves (no instructor scoping)', async () => {
    const upsert = jest.fn();
    const policy = new CourseAccessPolicy({ courseInstructor: { upsert } } as unknown as PrismaService);
    await policy.assignInstructor(courseId, user(['admin']));
    expect(upsert).not.toHaveBeenCalled();
  });
  it('checks object access of the course for open and edit, and for the course behind a lesson', async () => {
    const assertOpen = jest.fn(async () => undefined);
    const assertEdit = jest.fn(async () => undefined);
    const findFirst = jest.fn(async () => ({ courseId }));
    const policy = new CourseAccessPolicy(
      { lesson: { findFirst } } as unknown as PrismaService,
      { assertOpen, assertEdit } as never,
    );
    const admin = user(['admin']);
    const actor = { id: instructorId, organizationId, roles: ['admin'] };

    await policy.assertCourseAccess(courseId, admin);
    expect(assertOpen).toHaveBeenCalledWith(actor, 'course', courseId);
    await policy.assertCourseAccess(courseId, admin, 'edit');
    expect(assertEdit).toHaveBeenCalledWith(actor, 'course', courseId);

    await policy.assertLessonObjectAccess('lesson-1', admin, 'edit');
    expect(findFirst).toHaveBeenCalledWith({ where: { id: 'lesson-1', organizationId }, select: { courseId: true } });
    expect(assertEdit).toHaveBeenCalledTimes(2);

    findFirst.mockResolvedValueOnce(null as never);
    await expect(policy.assertLessonObjectAccess('missing', admin)).resolves.toBeUndefined();
    expect(assertOpen).toHaveBeenCalledTimes(1);
  });

  it('skips the lesson lookup when object access is not available', async () => {
    const findFirst = jest.fn();
    const policy = new CourseAccessPolicy({ lesson: { findFirst } } as unknown as PrismaService);
    await expect(policy.assertLessonObjectAccess('lesson-1', user(['admin']))).resolves.toBeUndefined();
    expect(findFirst).not.toHaveBeenCalled();
  });
  it('checks object access of the test for a test and for an attempt at it', async () => {
    const assertOpen = jest.fn(async () => undefined);
    const findFirst = jest.fn(async () => ({ assessmentId: 'a-1' }));
    const policy = new CourseAccessPolicy(
      { assessmentAttempt: { findFirst } } as unknown as PrismaService,
      { assertOpen } as never,
    );
    const learner = user(['learner']);
    const actor = { id: instructorId, organizationId, roles: ['learner'] };

    await policy.assertAssessmentObjectAccess('assessment', 'a-2', learner);
    expect(assertOpen).toHaveBeenLastCalledWith(actor, 'assessment', 'a-2');
    await policy.assertAssessmentObjectAccess('attempt', 'att-1', learner);
    expect(findFirst).toHaveBeenCalledWith({ where: { id: 'att-1', organizationId }, select: { assessmentId: true } });
    expect(assertOpen).toHaveBeenLastCalledWith(actor, 'assessment', 'a-1');

    findFirst.mockResolvedValueOnce(null as never);
    await policy.assertAssessmentObjectAccess('attempt', 'missing', learner);
    expect(assertOpen).toHaveBeenCalledTimes(2);

    await expect(new CourseAccessPolicy({} as PrismaService).assertAssessmentObjectAccess('assessment', 'a-3', learner)).resolves.toBeUndefined();
  });

  it('limits the list of tasks to the own courses of an instructor and leaves out courses narrowed to other people', async () => {
    const hiddenIds = jest.fn(async () => new Set([courseId]));
    const policy = new CourseAccessPolicy({} as PrismaService, { hiddenIds } as never);
    const own = { course: { instructors: { some: { instructorId, organizationId, deletedAt: null } } } };

    await expect(policy.lessonListScope(user(['instructor']))).resolves.toEqual({ AND: [own, { courseId: { notIn: [courseId] } }] });
    await expect(policy.lessonListScope(user(['mentor']))).resolves.toEqual({ AND: [{ courseId: { notIn: [courseId] } }] });
    await expect(policy.hiddenCourseIds(user(['mentor']))).resolves.toEqual([courseId]);
    expect(hiddenIds).toHaveBeenCalledWith({ id: instructorId, organizationId, roles: ['mentor'] }, 'course');
  });

  it('puts no limit on the list of tasks where nothing is narrowed', async () => {
    await expect(new CourseAccessPolicy({} as PrismaService).lessonListScope(user(['mentor']))).resolves.toEqual({});
    await expect(new CourseAccessPolicy({} as PrismaService).hiddenCourseIds(user(['mentor']))).resolves.toEqual([]);
  });
});
