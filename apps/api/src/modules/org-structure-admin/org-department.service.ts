import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { settlePeople } from '../assignment-rules/public.js';
import { newOperationId, recordOrgStructureEvent } from '../departments/public.js';

type Tx = Prisma.TransactionClient;
type Place = { organizationId: string; departmentId: string; actorId: string };

async function activeDepartment(tx: Tx, organizationId: string, id: string) {
  const department = await tx.department.findFirst({ where: { id, organizationId, status: 'active' }, select: { id: true, parentId: true } });
  if (!department) throw new NotFoundException('Department not found');
  return department;
}

async function activeUser(tx: Tx, organizationId: string, id: string) {
  const user = await tx.user.findFirst({ where: { id, organizationId, deletedAt: null, status: { not: 'archived' } }, select: { id: true } });
  if (!user) throw new NotFoundException('User not found');
}

/** Where the people and the nested departments of a removed department go: up, or (for a top one) to another top one or the first nested. */
async function placeAbove(tx: Tx, organizationId: string, department: { id: string; parentId: string | null }): Promise<string> {
  if (department.parentId) return department.parentId;
  const where = { organizationId, status: 'active' as const, id: { not: department.id } };
  const order = [{ sortOrder: 'asc' as const }, { name: 'asc' as const }];
  const top = await tx.department.findFirst({ where: { ...where, parentId: null }, orderBy: order, select: { id: true } });
  const other = top ?? (await tx.department.findFirst({ where: { ...where, parentId: department.id }, orderBy: order, select: { id: true } }));
  if (!other) throw new ConflictException('Cannot delete the only department');
  return other.id;
}

/** Closes the current memberships of the department and opens the same ones in `target` (the position stays). */
async function movePeople(tx: Tx, place: Place, target: string) {
  const { organizationId, departmentId } = place;
  const current = await tx.departmentMembership.findMany({
    where: { organizationId, departmentId, effectiveTo: null },
    select: { id: true, userId: true, isPrimary: true, positionId: true },
  });
  const now = new Date();
  for (const row of current) {
    await tx.departmentMembership.update({ where: { id: row.id }, data: { effectiveTo: now } });
    const there = await tx.departmentMembership.findFirst({ where: { organizationId, userId: row.userId, departmentId: target, effectiveTo: null }, select: { id: true } });
    if (there) {
      if (row.isPrimary) await tx.departmentMembership.update({ where: { id: there.id }, data: { isPrimary: true } });
      continue;
    }
    await tx.departmentMembership.create({
      data: { organizationId, userId: row.userId, departmentId: target, isPrimary: row.isPrimary, positionId: row.positionId, effectiveFrom: now },
    });
  }
  return current.map((row) => row.userId);
}

/** Stage 28.8: the head, the team and the removal of a department on the screen «Организационная структура». */
@Injectable()
export class OrgDepartmentService {
  constructor(private readonly prisma: PrismaService) {}

  async setHead(place: Place, userId: string | null) {
    const { organizationId, departmentId, actorId } = place;
    await this.prisma.$transaction(async (tx) => {
      await activeDepartment(tx, organizationId, departmentId);
      if (userId) await activeUser(tx, organizationId, userId);
      const current = { organizationId, departmentId, type: 'DIRECT' as const, effectiveTo: null };
      const now = new Date();
      // «Не назначен» leaves no direct head; another head replaces only the main one, the additional heads stay.
      await tx.departmentManager.updateMany({
        where: userId ? { ...current, isPrimary: true, userId: { not: userId } } : current,
        data: { effectiveTo: now },
      });
      if (userId) {
        const own = await tx.departmentManager.findFirst({ where: { ...current, userId }, select: { id: true } });
        if (own) await tx.departmentManager.update({ where: { id: own.id }, data: { isPrimary: true } });
        else await tx.departmentManager.create({ data: { organizationId, departmentId, userId, type: 'DIRECT', isPrimary: true, effectiveFrom: now } });
      }
      await recordOrgStructureEvent(tx, {
        organizationId, actorId, entityType: 'department', entityId: departmentId, eventType: 'department.updated',
        operationId: newOperationId(), metadata: { headId: userId },
      });
    });
    return { headId: userId };
  }

  async setSeeBelow(place: Place, seeBelow: boolean) {
    const { organizationId, departmentId } = place;
    await activeDepartment(this.prisma, organizationId, departmentId);
    await this.prisma.department.update({ where: { id: departmentId }, data: { seeBelow } });
    return { seeBelow };
  }

  async addTeamMember(place: Place, userId: string, role: 'deputy' | 'hrbp' | 'mentor' | 'trainer') {
    const { organizationId, departmentId } = place;
    await activeDepartment(this.prisma, organizationId, departmentId);
    await activeUser(this.prisma, organizationId, userId);
    try {
      return await this.prisma.departmentTeamMember.create({ data: { organizationId, departmentId, userId, role }, select: { id: true, userId: true, role: true } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This person already has this role in the department');
      }
      throw error;
    }
  }

  async removeTeamMember(organizationId: string, id: string) {
    const removed = await this.prisma.departmentTeamMember.deleteMany({ where: { id, organizationId } });
    if (removed.count === 0) throw new NotFoundException('Team member not found');
    return { removed: true };
  }

  /** Deletes a department the way the screen says: nested departments and people go one level up, then it is archived. */
  async dissolve(place: Place) {
    const { organizationId, departmentId, actorId } = place;
    const { moved, ...result } = await this.prisma.$transaction(async (tx) => {
      const department = await activeDepartment(tx, organizationId, departmentId);
      const target = await placeAbove(tx, organizationId, department);
      const children = await tx.department.updateMany({ where: { organizationId, parentId: departmentId }, data: { parentId: department.parentId } });
      const moved = await movePeople(tx, place, target);
      const people = moved.length;
      const here = { organizationId, departmentId };
      await tx.departmentManager.updateMany({ where: { ...here, effectiveTo: null }, data: { effectiveTo: new Date() } });
      await tx.workplace.updateMany({ where: here, data: { departmentId: target } });
      await tx.assignmentRule.updateMany({ where: here, data: { departmentId: target } });
      await tx.assignment.updateMany({ where: here, data: { departmentId: target } });
      await tx.department.update({ where: { id: departmentId }, data: { status: 'archived', archivedAt: new Date() } });
      await recordOrgStructureEvent(tx, {
        organizationId, actorId, entityType: 'department', entityId: departmentId, eventType: 'department.archived',
        operationId: newOperationId(), metadata: { movedTo: target, children: children.count, people },
      });
      return { movedTo: target, children: children.count, people, moved };
    }, { timeout: 30_000 });
    await settlePeople(this.prisma, organizationId, [...new Set(moved)], 'move');
    return result;
  }
}
