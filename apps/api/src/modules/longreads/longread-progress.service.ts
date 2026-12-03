import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import type { CourseScopedUser } from '../course-access/public.js';
import { getSubtreeDepartmentIds } from '../departments/public.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import { LongreadEntityService } from './longread-entity.service.js';

/** Who has to read again, and where: `courseId` names the course place, left out it is the standalone reading. */
export const resetProgressSchema = z.object({
  courseId: z.string().uuid().nullable().optional(),
  userIds: z.array(z.string().uuid()).max(500).default([]),
  groupIds: z.array(z.string().uuid()).max(50).default([]),
  departmentIds: z.array(z.string().uuid()).max(50).default([]),
  includeDescendants: z.boolean().default(false),
}).strict().refine((value) => value.userIds.length + value.groupIds.length + value.departmentIds.length > 0, { message: 'Choose who has to read again' });
export type ResetProgressInput = z.infer<typeof resetProgressSchema>;

/**
 * PR 548: "make them read it again". The result that is replaced is written to `longread_progress_resets`; the live row
 * starts from the beginning on the latest published version and the person gets a notification.
 */
@Injectable()
export class LongreadProgressService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entities: LongreadEntityService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
    private readonly orgAccessScope: OrganizationAccessScopeService = new OrganizationAccessScopeService(prisma, new ManagerTeamScope()),
  ) {}

  async reset(longreadId: string, actor: CourseScopedUser, input: ResetProgressInput) {
    const longread = await this.entities.assertAuthor(longreadId, actor);
    const { organizationId } = actor;
    const courseId = input.courseId ?? null;
    const lessonId = courseId ? await this.entities.lessonInCourse(longreadId, courseId, organizationId) : null;

    const candidates = new Set(input.userIds);
    if (input.groupIds.length) {
      const members = await this.prisma.groupMember.findMany({ where: { organizationId, groupId: { in: input.groupIds }, deletedAt: null }, select: { userId: true } });
      for (const member of members) candidates.add(member.userId);
    }
    if (input.departmentIds.length) {
      const departmentIds = input.includeDescendants ? await getSubtreeDepartmentIds(this.prisma, input.departmentIds, organizationId) : input.departmentIds;
      const memberships = await this.prisma.departmentMembership.findMany({ where: { organizationId, departmentId: { in: departmentIds }, isPrimary: true, effectiveTo: null }, select: { userId: true } });
      for (const membership of memberships) candidates.add(membership.userId);
    }
    // A manager reaches only their own team; whoever is outside it is counted as skipped, never reset.
    const allowed = await this.prisma.user.findMany({
      where: { AND: [{ organizationId, deletedAt: null, id: { in: [...candidates] } }, await this.orgAccessScope.user(actor)] }, select: { id: true },
    });

    let reset = 0;
    await this.prisma.$transaction(async (tx) => {
      for (const { id: userId } of allowed) {
        const include = { longreadRevision: { select: { number: true } } };
        const row = lessonId
          ? await tx.progress.findFirst({ where: { organizationId, lessonId, userId, deletedAt: null }, include })
          : await tx.longreadReading.findFirst({ where: { organizationId, longreadId, userId }, include });
        if (!row) continue;
        await tx.longreadProgressReset.create({ data: {
          organizationId, longreadId, courseId, userId, resetBy: actor.id,
          previous: { status: row.status, score: row.score, completedAt: row.completedAt?.toISOString() ?? null, version: row.longreadRevision?.number ?? null } as Prisma.InputJsonValue,
        } });
        const fresh = { status: 'in_progress' as const, score: null, completedAt: null, longreadReadingState: { resetAt: Date.now() }, longreadRevisionId: null };
        if (lessonId) await tx.progress.update({ where: { id: row.id }, data: fresh });
        else await tx.longreadReading.update({ where: { id: row.id }, data: fresh });
        await tx.notification.create({ data: {
          organizationId, userId, type: 'longread_reset', data: { longreadId, longreadTitle: longread.title },
          link: lessonId ? `/learn/lessons/${lessonId}` : `/learn/longreads/${longreadId}`,
        } });
        reset += 1;
      }
    });
    await this.auditLog.record({
      organizationId, actorId: actor.id, action: 'longread.progress_reset', targetType: 'longread', targetId: longreadId,
      summary: `Asked ${reset} people to read longread ${longread.title} again`, metadata: { courseId, reset, requested: candidates.size },
    });
    return { reset, skipped: candidates.size - reset };
  }
}
