/// <reference types="jest" />

import { PrismaClient } from '@prisma/client';

import { assertSafeTestDatabase } from './database-test-safety.js';

type SeedModule = {
  seedMockupDemo(prisma: PrismaClient): Promise<void>;
  mockupDemoCounts(): Record<string, number>;
  MOCKUP_DEMO_ORG_SLUG: string;
};

/**
 * PR 646: the demo dataset exported from the admin mockup loads into its own
 * organization, has the sizes of the mockup, can be loaded twice without
 * duplicates, and never touches another organization.
 */
describe('mockup demo seed (database)', () => {
  const prisma = new PrismaClient();
  let seed: SeedModule;
  let orgId: string;

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, {
      allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true',
    });
    seed = await import(new URL('../../prisma/mockup-demo-seed.mjs', import.meta.url).href) as SeedModule;
  });

  afterAll(async () => {
    if (orgId) {
      const where = { organizationId: orgId };
      await prisma.notification.deleteMany({ where });
      await prisma.reportSchedule.deleteMany({ where });
      await prisma.workplace.deleteMany({ where });
      await prisma.checklistLocationCapture.deleteMany({ where });
      await prisma.checklistSession.deleteMany({ where });
      await prisma.checklistInstance.deleteMany({ where });
      await prisma.checklistWorkplaceSettings.deleteMany({ where });
      await prisma.checklist.deleteMany({ where });
      await prisma.progress.deleteMany({ where });
      await prisma.certificate.deleteMany({ where });
      await prisma.assessmentAttempt.deleteMany({ where });
      await prisma.assessment.deleteMany({ where });
      await prisma.assignment.deleteMany({ where });
      await prisma.courseMaterial.deleteMany({ where });
      await prisma.course.deleteMany({ where });
      await prisma.longread.deleteMany({ where });
      await prisma.libraryFolder.deleteMany({ where });
      await prisma.groupMember.deleteMany({ where });
      await prisma.group.deleteMany({ where });
      await prisma.departmentMembership.deleteMany({ where });
      await prisma.position.deleteMany({ where });
      await prisma.department.deleteMany({ where: { ...where, parentId: { not: null } } });
      await prisma.department.deleteMany({ where });
      await prisma.departmentType.deleteMany({ where });
      await prisma.membership.deleteMany({ where });
      await prisma.user.deleteMany({ where });
      await prisma.organization.deleteMany({ where: { id: orgId } });
    }
    await prisma.$disconnect();
  });

  it('loads the mockup data with the same sizes and is safe to repeat', async () => {
    const before = await prisma.organization.count();
    await seed.seedMockupDemo(prisma);
    await seed.seedMockupDemo(prisma);
    const org = await prisma.organization.findUniqueOrThrow({ where: { slug: seed.MOCKUP_DEMO_ORG_SLUG } });
    orgId = org.id;
    expect(await prisma.organization.count()).toBe(before + 1);

    const want = seed.mockupDemoCounts();
    const where = { organizationId: orgId };
    expect({
      users: await prisma.user.count({ where }),
      departments: await prisma.department.count({ where }),
      positions: await prisma.position.count({ where }),
      groups: await prisma.group.count({ where }),
      courses: await prisma.course.count({ where }),
      lessons: await prisma.lesson.count({ where }),
      materials: await prisma.courseMaterial.count({ where }),
      assignments: await prisma.assignment.count({ where }),
      assessments: await prisma.assessment.count({ where }),
      attempts: await prisma.assessmentAttempt.count({ where }),
      certificates: await prisma.certificate.count({ where }),
      workSubmissions: await prisma.workSubmission.count({ where }),
    }).toEqual(want);
    // The learning picture of the demo: lesson progress behind every started course and unread notices for the administrator.
    expect(await prisma.progress.count({ where })).toBeGreaterThan(0);
    // «Карта проверок» and «Отчёты» of the reference: 4 checklists with the places of their checks and 3 timetables.
    expect(await prisma.checklist.count({ where })).toBe(4);
    expect(await prisma.checklistLocationCapture.count({ where })).toBe(await prisma.checklistInstance.count({ where }));
    expect(await prisma.checklistInstance.count({ where })).toBeGreaterThanOrEqual(20);
    expect(await prisma.reportSchedule.count({ where })).toBe(3);
    // Three unread notices of the administrator and three of the person the portal screens are shown as.
    expect(await prisma.notification.count({ where: { ...where, readAt: null } })).toBe(6);
    expect(want).toMatchObject({ users: 48, courses: 9, lessons: 34, assignments: 102, attempts: 69, certificates: 42 });
  });
});
