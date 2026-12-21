import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { matchGroupRule } from '../groups/public.js';
import { applyRulesForUser } from './assignment-rules.engine.js';
import type { AssignmentRuleBody } from './assignment-rules.schemas.js';
import { assignmentRulePreviewSchema, assignmentRuleUpdateSchema } from './assignment-rules.schemas.js';

type UpdateBody = z.infer<typeof assignmentRuleUpdateSchema>;

const ruleSelect = {
  id: true,
  name: true,
  trigger: true,
  departmentId: true,
  positionId: true,
  role: true,
  dueDays: true,
  unassign: true,
  enabled: true,
  createdAt: true,
  updatedAt: true,
  courses: { select: { course: { select: { id: true, title: true } } } },
  department: { select: { name: true } },
  position: { select: { title: true } },
  _count: { select: { grants: true } },
} as const;

@Injectable()
export class AssignmentRulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  /** The rules with what they reach, and the last runs of the log. */
  async list(organizationId: string) {
    const [rules, runs] = await Promise.all([
      this.prisma.assignmentRule.findMany({ where: { organizationId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: ruleSelect }),
      this.prisma.assignmentRuleRun.findMany({
        where: { organizationId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 20,
        select: { id: true, trigger: true, userId: true, assigned: true, removed: true, createdAt: true },
      }),
    ]);
    return {
      rules: rules.map((rule) => ({
        id: rule.id,
        name: rule.name,
        trigger: rule.trigger,
        departmentId: rule.departmentId,
        departmentName: rule.department?.name ?? null,
        positionId: rule.positionId,
        positionTitle: rule.position?.title ?? null,
        role: rule.role,
        dueDays: rule.dueDays,
        unassign: rule.unassign,
        enabled: rule.enabled,
        courses: rule.courses.map((item) => item.course),
        reached: rule._count.grants,
        createdAt: rule.createdAt,
        updatedAt: rule.updatedAt,
      })),
      runs,
    };
  }

  async create(organizationId: string, actorId: string | null, body: AssignmentRuleBody) {
    await this.ensureReferences(organizationId, body);
    const created = await this.prisma.assignmentRule.create({
      data: {
        organizationId,
        name: body.name,
        trigger: body.trigger,
        departmentId: body.departmentId,
        positionId: body.positionId,
        role: body.role,
        dueDays: body.dueDays,
        unassign: body.unassign,
        enabled: body.enabled,
        createdBy: actorId,
        courses: { create: body.courseIds.map((courseId) => ({ courseId })) },
      },
      select: { id: true },
    });
    await this.auditLog.record({ organizationId, actorId, action: 'assignment_rule.created', targetType: 'assignment_rule', targetId: created.id, summary: `Assignment rule created: ${body.name}`, metadata: { trigger: body.trigger, courses: body.courseIds.length } });
    return this.getOne(organizationId, created.id);
  }

  async update(organizationId: string, id: string, body: UpdateBody, actorId: string | null = null) {
    const existing = await this.prisma.assignmentRule.findFirst({ where: { id, organizationId }, select: { id: true, name: true } });
    if (!existing) throw new NotFoundException('Assignment rule not found');
    await this.ensureReferences(organizationId, body);
    await this.prisma.$transaction(async (tx) => {
      await tx.assignmentRule.update({
        where: { id },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.trigger !== undefined ? { trigger: body.trigger } : {}),
          ...(body.departmentId !== undefined ? { departmentId: body.departmentId } : {}),
          ...(body.positionId !== undefined ? { positionId: body.positionId } : {}),
          ...(body.role !== undefined ? { role: body.role } : {}),
          ...(body.dueDays !== undefined ? { dueDays: body.dueDays } : {}),
          ...(body.unassign !== undefined ? { unassign: body.unassign } : {}),
          ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
        },
      });
      if (body.courseIds) {
        await tx.assignmentRuleCourse.deleteMany({ where: { ruleId: id } });
        await tx.assignmentRuleCourse.createMany({ data: body.courseIds.map((courseId) => ({ ruleId: id, courseId })) });
      }
    });
    await this.auditLog.record({ organizationId, actorId, action: 'assignment_rule.updated', targetType: 'assignment_rule', targetId: id, summary: `Assignment rule changed: ${body.name ?? existing.name}`, metadata: { fields: Object.keys(body) } });
    return this.getOne(organizationId, id);
  }

  /** Deleting a rule keeps the assignments it already made; only the link to the rule goes away. */
  async remove(organizationId: string, id: string, actorId: string | null = null) {
    const existing = await this.prisma.assignmentRule.findFirst({ where: { id, organizationId }, select: { id: true, name: true } });
    if (!existing) throw new NotFoundException('Assignment rule not found');
    await this.prisma.assignmentRule.delete({ where: { id } });
    await this.auditLog.record({ organizationId, actorId, action: 'assignment_rule.deleted', targetType: 'assignment_rule', targetId: id, summary: `Assignment rule deleted: ${existing.name}` });
    return { id };
  }

  /** How many active people fit a condition now (the number shown under the rule form). */
  async preview(organizationId: string, body: unknown) {
    const condition = assignmentRulePreviewSchema.parse(body);
    const ids = await matchGroupRule(this.prisma, organizationId, {
      ...(condition.departmentId ? { departmentId: condition.departmentId } : {}),
      ...(condition.positionId ? { positionId: condition.positionId } : {}),
      ...(condition.role ? { role: condition.role } : {}),
    });
    return { count: ids.length };
  }

  /** «Применить сейчас»: checks every active person against every enabled rule; one entry in the log. */
  async runAll(organizationId: string, actorId: string | null) {
    const people = await this.prisma.user.findMany({ where: { organizationId, deletedAt: null, status: 'active' }, select: { id: true } });
    let assigned = 0;
    let removed = 0;
    for (const person of people) {
      const result = await applyRulesForUser(this.prisma, organizationId, person.id, 'manual');
      assigned += result.assigned;
      removed += result.removed;
    }
    await this.prisma.assignmentRuleRun.create({ data: { organizationId, trigger: 'manual', userId: actorId, assigned, removed } });
    await this.auditLog.record({ organizationId, actorId, action: 'assignment_rule.run', targetType: 'organization', targetId: organizationId, summary: `Assignment rules applied: ${assigned} assigned, ${removed} removed`, metadata: { assigned, removed, checked: people.length } });
    return { assigned, removed, checked: people.length };
  }

  private async getOne(organizationId: string, id: string) {
    const all = await this.list(organizationId);
    const found = all.rules.find((rule) => rule.id === id);
    if (!found) throw new NotFoundException('Assignment rule not found');
    return found;
  }

  private async ensureReferences(organizationId: string, body: Partial<AssignmentRuleBody>) {
    if (body.departmentId) {
      const found = await this.prisma.department.findFirst({ where: { id: body.departmentId, organizationId }, select: { id: true } });
      if (!found) throw new NotFoundException('Department not found');
    }
    if (body.positionId) {
      const found = await this.prisma.position.findFirst({ where: { id: body.positionId, organizationId }, select: { id: true } });
      if (!found) throw new NotFoundException('Position not found');
    }
    if (body.courseIds) {
      const found = await this.prisma.course.count({ where: { id: { in: body.courseIds }, organizationId, deletedAt: null } });
      if (found !== new Set(body.courseIds).size) throw new BadRequestException('Some courses were not found');
    }
  }
}
