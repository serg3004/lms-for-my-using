import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';

export const competencyBodySchema = z.object({
  name: z.string().trim().min(1).max(120),
  courseIds: z.array(z.guid()).max(100).default([]),
});
export const competencyLevelSchema = z.object({ level: z.number().int().min(0).max(3) });

const COMPETENCY_MAX_LEVEL = 3;

/** Level an employee has reached: the share of the competency's courses they completed, on a 0..3 scale. */
export function competencyLevel(completedCourses: number, totalCourses: number): number {
  if (totalCourses <= 0) return 0;
  return Math.round((COMPETENCY_MAX_LEVEL * Math.min(completedCourses, totalCourses)) / totalCourses);
}

@Injectable()
export class CompetenciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  async overview(organizationId: string) {
    const [competencies, requirements] = await Promise.all([
      this.prisma.competency.findMany({
        where: { organizationId },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, courses: { select: { courseId: true } } },
      }),
      this.prisma.positionCompetency.findMany({ where: { organizationId }, select: { positionId: true, competencyId: true, level: true } }),
    ]);
    return {
      competencies: competencies.map((competency) => ({ id: competency.id, name: competency.name, courseIds: competency.courses.map((course) => course.courseId) })),
      requirements,
    };
  }

  async create(organizationId: string, input: z.infer<typeof competencyBodySchema>, actorId: string | null = null) {
    await this.assertCourses(organizationId, input.courseIds);
    try {
      const created = await this.prisma.competency.create({
        data: { organizationId, name: input.name, courses: { create: input.courseIds.map((courseId) => ({ courseId, organizationId })) } },
        select: { id: true },
      });
      await this.auditLog.record({ organizationId, actorId, action: 'competency.created', targetType: 'competency', targetId: created.id, summary: `Competency created: ${input.name}`, metadata: { courses: input.courseIds.length } });
      return { id: created.id };
    } catch (error) {
      throw this.nameConflict(error);
    }
  }

  async update(organizationId: string, id: string, input: z.infer<typeof competencyBodySchema>, actorId: string | null = null) {
    await this.assertExists(organizationId, id);
    await this.assertCourses(organizationId, input.courseIds);
    try {
      await this.prisma.$transaction([
        this.prisma.competencyCourse.deleteMany({ where: { competencyId: id, organizationId } }),
        this.prisma.competency.update({
          where: { id },
          data: { name: input.name, courses: { create: input.courseIds.map((courseId) => ({ courseId, organizationId })) } },
        }),
      ]);
    } catch (error) {
      throw this.nameConflict(error);
    }
    await this.auditLog.record({ organizationId, actorId, action: 'competency.updated', targetType: 'competency', targetId: id, summary: `Competency changed: ${input.name}`, metadata: { courses: input.courseIds.length } });
    return { id };
  }

  async remove(organizationId: string, id: string, actorId: string | null = null) {
    await this.assertExists(organizationId, id);
    await this.prisma.competency.delete({ where: { id } });
    await this.auditLog.record({ organizationId, actorId, action: 'competency.deleted', targetType: 'competency', targetId: id, summary: 'Competency deleted' });
    return { deleted: true };
  }

  /** Required level of a competency for a position; level 0 clears the requirement. */
  async setRequirement(organizationId: string, competencyId: string, positionId: string, level: number, actorId: string | null = null) {
    await this.assertExists(organizationId, competencyId);
    const position = await this.prisma.position.findFirst({ where: { id: positionId, organizationId }, select: { id: true } });
    if (!position) throw new NotFoundException('Position not found');
    if (level === 0) {
      await this.prisma.positionCompetency.deleteMany({ where: { positionId, competencyId, organizationId } });
    } else {
      await this.prisma.positionCompetency.upsert({
        where: { positionId_competencyId: { positionId, competencyId } },
        create: { positionId, competencyId, organizationId, level },
        update: { level },
      });
    }
    await this.auditLog.record({ organizationId, actorId, action: 'competency.requirement_set', targetType: 'competency', targetId: competencyId, summary: `Required level ${level} set for a position`, metadata: { positionId, level } });
    return { positionId, competencyId, level };
  }

  /** Active employees whose level is below what their position requires. */
  async gaps(organizationId: string, onlyUserId?: string) {
    const requirements = await this.prisma.positionCompetency.findMany({
      where: { organizationId },
      select: { positionId: true, level: true, competency: { select: { id: true, name: true, courses: { select: { courseId: true } } } } },
    });
    if (requirements.length === 0) return [];

    const people = await this.prisma.departmentMembership.findMany({
      where: {
        organizationId,
        isPrimary: true,
        effectiveTo: null,
        positionId: { in: [...new Set(requirements.map((requirement) => requirement.positionId))] },
        user: { deletedAt: null, status: 'active', ...(onlyUserId ? { id: onlyUserId } : {}) },
      },
      select: {
        positionId: true,
        position: { select: { title: true } },
        user: { select: { id: true, firstName: true, lastName: true } },
      },
      take: 500,
    });
    const userIds = people.map((person) => person.user.id);
    const courseIds = [...new Set(requirements.flatMap((requirement) => requirement.competency.courses.map((course) => course.courseId)))];
    const done = userIds.length && courseIds.length
      ? await this.prisma.assignment.findMany({
          where: { organizationId, userId: { in: userIds }, courseId: { in: courseIds }, status: 'completed', deletedAt: null },
          select: { userId: true, courseId: true },
        })
      : [];
    const doneKey = new Set(done.map((row) => `${row.userId}:${row.courseId}`));

    const result = [];
    for (const person of people) {
      const missing = [];
      for (const requirement of requirements.filter((row) => row.positionId === person.positionId)) {
        const courses = requirement.competency.courses.map((course) => course.courseId);
        const current = competencyLevel(courses.filter((courseId) => doneKey.has(`${person.user.id}:${courseId}`)).length, courses.length);
        if (current < requirement.level) {
          missing.push({ competencyId: requirement.competency.id, name: requirement.competency.name, required: requirement.level, current });
        }
      }
      if (missing.length) {
        result.push({
          userId: person.user.id,
          name: `${person.user.lastName} ${person.user.firstName}`.trim(),
          position: person.position?.title ?? '',
          missing,
        });
      }
    }
    return result;
  }

  /** Assigns the published courses of the missing competencies the person has not finished and is not already taking. */
  async fillGaps(organizationId: string, userId: string, actorId: string | null = null) {
    const [gap] = await this.gaps(organizationId, userId);
    if (!gap) return { assigned: 0 };
    const missingIds = gap.missing.map((item) => item.competencyId);
    const links = await this.prisma.competencyCourse.findMany({
      where: { organizationId, competencyId: { in: missingIds }, course: { status: 'published', deletedAt: null } },
      select: { courseId: true },
    });
    const courseIds = [...new Set(links.map((link) => link.courseId))];
    const existing = await this.prisma.assignment.findMany({
      where: { organizationId, userId, courseId: { in: courseIds }, status: { in: ['assigned', 'completed'] }, deletedAt: null },
      select: { courseId: true },
    });
    const have = new Set(existing.map((row) => row.courseId));
    const toAssign = courseIds.filter((courseId) => !have.has(courseId));
    if (toAssign.length) {
      await this.prisma.assignment.createMany({
        data: toAssign.map((courseId) => ({ organizationId, userId, courseId, source: 'competency' })),
      });
    }
    await this.auditLog.record({ organizationId, actorId, action: 'competency.gaps_filled', targetType: 'user', targetId: userId, summary: `Courses assigned to close competency gaps: ${toAssign.length}`, metadata: { assigned: toAssign.length } });
    return { assigned: toAssign.length };
  }

  private async assertExists(organizationId: string, id: string) {
    const found = await this.prisma.competency.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException('Competency not found');
  }

  private async assertCourses(organizationId: string, courseIds: string[]) {
    if (courseIds.length === 0) return;
    const found = await this.prisma.course.count({ where: { id: { in: courseIds }, organizationId, deletedAt: null } });
    if (found !== new Set(courseIds).size) throw new NotFoundException('Course not found');
  }

  private nameConflict(error: unknown): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new ConflictException('A competency with this name already exists');
    }
    return error;
  }
}
