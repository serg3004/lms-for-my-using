import { jest } from '@jest/globals';

import type { AuthenticatedRequest } from '../auth/public.js';
import type { CourseAccessPolicy } from '../course-access/public.js';
import type { CoursePrerequisitesService } from '../course-prerequisites/public.js';
import type { CourseEnrollmentService } from './course-enrollment.service.js';
import { CoursesController } from './courses.controller.js';
import type { CoursesService } from './courses.service.js';

describe('CoursesController summaries', () => {
  it.each([
    { roles: ['instructor'], scoped: true, expectedInstructorId: 'user-1' },
    { roles: ['manager'], scoped: false, expectedInstructorId: undefined },
  ] as const)(
    'uses authenticated organization and instructor scope for $roles',
    async ({ roles, scoped, expectedInstructorId }) => {
      const listCourseSummaries = jest.fn();
      const service = { listCourseSummaries } as unknown as CoursesService;
      const courseAccess = { isInstructorScoped: jest.fn(() => scoped), hiddenCourseIds: jest.fn(async () => []) } as unknown as CourseAccessPolicy;
      const controller = new CoursesController(service, courseAccess);
      const request = {
        currentUser: { id: 'user-1', organizationId: 'org-1', roles },
      } as unknown as AuthenticatedRequest;

      await controller.listCourseSummaries(request, { page: '2', pageSize: '25' });

      expect(courseAccess.isInstructorScoped).toHaveBeenCalledWith(request.currentUser);
      expect(listCourseSummaries).toHaveBeenCalledWith('org-1', 2, 25, expectedInstructorId, expect.any(Object));
    },
  );

  it('applies instructor scope to the regular course list', async () => {
    const listCourses = jest.fn();
    const service = { listCourses } as unknown as CoursesService;
    const courseAccess = { isInstructorScoped: jest.fn(() => true), hiddenCourseIds: jest.fn(async () => ['closed']) } as unknown as CourseAccessPolicy;
    const controller = new CoursesController(service, courseAccess);
    const request = {
      currentUser: { id: 'user-1', organizationId: 'org-1', roles: ['instructor'] },
    } as unknown as AuthenticatedRequest;

    await controller.listCourses(request, {});

    expect(listCourses).toHaveBeenCalledWith('org-1', { page: 1, pageSize: 20 }, { instructorId: 'user-1', visibility: { hideDrafts: false, hiddenIds: ['closed'] }, folderId: undefined });
  });

  it('checks course access before returning an individual course', async () => {
    const getCourse = jest.fn(async () => ({ id: 'course-1' }));
    const assertCourseAccess = jest.fn(async () => undefined);
    const controller = new CoursesController(
      { getCourse } as unknown as CoursesService,
      { assertCourseAccess } as unknown as CourseAccessPolicy,
    );
    const request = {
      currentUser: { id: 'user-1', organizationId: 'org-1', roles: ['instructor'] },
    } as unknown as AuthenticatedRequest;

    await expect(controller.getCourse('course-1', request)).resolves.toEqual({ id: 'course-1' });
    expect(assertCourseAccess).toHaveBeenCalledWith('course-1', request.currentUser);
    expect(getCourse).toHaveBeenCalledWith('course-1', 'org-1', false);
  });
});

describe('CoursesController self-enrollment and requirements (stage 28.10)', () => {
  const request = { currentUser: { id: 'user-1', organizationId: 'org-1', roles: ['employee'] } } as unknown as AuthenticatedRequest;

  function setup() {
    const assertCourseAccess = jest.fn(async () => undefined);
    const enrollment = { catalog: jest.fn(async () => ({ items: [] })), enroll: jest.fn(async () => ({ enrolled: true })) };
    const prerequisites = { list: jest.fn(async () => []), replace: jest.fn(async () => []), lockState: jest.fn(async () => ({ locked: false })) };
    const service = { getCourseCompletion: jest.fn(async () => ({ completed: false })), listInstructors: jest.fn(async () => []) };
    const controller = new CoursesController(
      service as unknown as CoursesService,
      { assertCourseAccess } as unknown as CourseAccessPolicy,
      prerequisites as unknown as CoursePrerequisitesService,
      {} as never,
      enrollment as unknown as CourseEnrollmentService,
    );
    return { controller, assertCourseAccess, enrollment, prerequisites, service };
  }

  it('lists open courses and enrolls the signed-in person, never another one', async () => {
    const { controller, enrollment } = setup();

    await controller.selfEnrollmentCatalog(request);
    await controller.enrollSelf('course-1', request);

    expect(enrollment.catalog).toHaveBeenCalledWith(request.currentUser);
    expect(enrollment.enroll).toHaveBeenCalledWith('course-1', request.currentUser);
  });

  it('asks for the right to the course before reading or changing what it requires', async () => {
    const { controller, assertCourseAccess, prerequisites } = setup();
    const required = '11111111-1111-4111-8111-111111111111';

    await controller.listPrerequisites('course-1', request);
    await controller.getLockState('course-1', request);
    await controller.setPrerequisites('course-1', { courseIds: [required] }, request);

    expect(assertCourseAccess).toHaveBeenLastCalledWith('course-1', request.currentUser, 'edit');
    expect(prerequisites.list).toHaveBeenCalledWith('course-1', 'org-1');
    expect(prerequisites.lockState).toHaveBeenCalledWith('course-1', 'user-1', 'org-1');
    expect(prerequisites.replace).toHaveBeenCalledWith('course-1', 'org-1', [required], 'user-1');
  });

  it('answers completion and instructors inside the organization of the person', async () => {
    const { controller, service } = setup();

    await controller.getCourseCompletion('course-1', request);
    await controller.listInstructors('course-1', request);

    expect(service.getCourseCompletion).toHaveBeenCalledWith('course-1', 'user-1', 'org-1');
    expect(service.listInstructors).toHaveBeenCalledWith('course-1', 'org-1');
  });
});
