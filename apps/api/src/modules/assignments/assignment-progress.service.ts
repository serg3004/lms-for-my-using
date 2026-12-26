import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { ManagerTeamScope, normalizeActor } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import type { RecordAssignmentProgressInput } from './assignments.schemas.js';
import { assignmentSelect } from './assignments.service.js';

@Injectable()
export class AssignmentProgressService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
    private readonly teamScope: ManagerTeamScope = new ManagerTeamScope(),
  ) {}

  /**
   * Stage 28.5 («Записать прогресс»): the share of the course a person has passed, recorded by hand. Lessons the learner finished
   * stay finished; 100 closes the assignment and records the course as passed (with the score), less than 100 reopens it.
   */
  async recordProgress(assignmentId: string, actorInput: TeamScopeActor | string, input: RecordAssignmentProgressInput) {
    const actor = normalizeActor(actorInput);
    const organizationId = actor.organizationId;
    const assignment = await this.prisma.assignment.findFirst({
      where: { id: assignmentId, organizationId, ...this.teamScope.assignment(actor), deletedAt: null },
      select: { id: true, userId: true, courseId: true },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');
    const { userId, courseId } = assignment;
    if (!userId) throw new ConflictException('Progress is recorded for one person, not for a group or a department');
    const done = input.percent >= 100;
    const updated = await this.prisma.$transaction(async (tx) => {
      const key = { organizationId, courseId, userId, lessonId: null, deletedAt: null };
      const row = await tx.progress.findFirst({ where: key, select: { id: true } });
      if (done) {
        const data = { status: 'completed' as const, completedAt: new Date(), score: input.score ?? null };
        if (row) await tx.progress.update({ where: { id: row.id }, data });
        else await tx.progress.create({ data: { organizationId, courseId, userId, ...data } });
      } else if (row) {
        await tx.progress.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
      }
      return tx.assignment.update({ where: { id: assignmentId, organizationId }, data: { progressPercent: input.percent, status: done ? 'completed' : 'assigned' }, select: assignmentSelect });
    });
    await this.auditLog.record({ organizationId, actorId: actor.id || null, action: 'assignment.progress_recorded', targetType: 'assignment', targetId: assignmentId, summary: `Recorded progress ${input.percent}%`, metadata: { courseId, percent: input.percent } });
    return updated;
  }
}
