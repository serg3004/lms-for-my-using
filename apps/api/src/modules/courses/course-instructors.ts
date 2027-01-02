import { NotFoundException } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service.js';

const instructorSummarySelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
} as const;

export async function fetchInstructors(prisma: PrismaService, courseId: string, organizationId: string) {
  const instructors = await prisma.courseInstructor.findMany({
    where: { courseId, organizationId, deletedAt: null },
    orderBy: { assignedAt: 'asc' },
    select: { instructor: { select: instructorSummarySelect } },
  });

  return instructors.map((entry) => entry.instructor);
}

/** Only a person with the instructor role of this organization can lead a course. */
export async function addCourseInstructor(prisma: PrismaService, courseId: string, organizationId: string, instructorId: string) {
  const instructor = await prisma.user.findFirst({
    where: {
      id: instructorId,
      organizationId,
      deletedAt: null,
      memberships: {
        some: {
          organizationId,
          role: 'instructor',
        },
      },
    },
    select: { id: true },
  });

  if (!instructor) {
    throw new NotFoundException('User not found');
  }

  await prisma.courseInstructor.upsert({
    where: { courseId_instructorId: { courseId, instructorId } },
    create: { courseId, instructorId, organizationId },
    update: { deletedAt: null },
  });
}

export async function removeCourseInstructor(prisma: PrismaService, courseId: string, organizationId: string, instructorId: string) {
  const assignment = await prisma.courseInstructor.findFirst({
    where: { courseId, instructorId, organizationId, deletedAt: null },
    select: { courseId: true, instructorId: true },
  });

  if (!assignment) {
    throw new NotFoundException('Course instructor not found');
  }

  await prisma.courseInstructor.update({
    where: { courseId_instructorId: { courseId, instructorId } },
    data: { deletedAt: new Date() },
  });
}
