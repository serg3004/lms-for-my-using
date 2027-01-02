import { NotFoundException } from '@nestjs/common';

import { LEGACY_LIST_LIMIT } from '../../common/query-limits.js';
import type { PrismaService } from '../../database/prisma.service.js';

const userSummarySelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
} as const;

type Member = { groupId: string; userId: string; organizationId: string };
type Manager = { groupId: string; managerId: string; organizationId: string };

export async function fetchMembers(prisma: PrismaService, groupId: string, organizationId: string) {
  const members = await prisma.groupMember.findMany({
    where: { groupId, organizationId, deletedAt: null },
    orderBy: { createdAt: 'asc' },
    take: LEGACY_LIST_LIMIT,
    select: { user: { select: userSummarySelect } },
  });

  return members.map((member) => member.user);
}

export async function fetchManagers(prisma: PrismaService, groupId: string, organizationId: string) {
  const managers = await prisma.managerGroup.findMany({
    where: { groupId, organizationId, deletedAt: null },
    orderBy: { createdAt: 'asc' },
    take: LEGACY_LIST_LIMIT,
    select: { manager: { select: userSummarySelect } },
  });

  return managers.map((entry) => entry.manager);
}

export async function putMember(prisma: PrismaService, { groupId, userId, organizationId }: Member) {
  await prisma.groupMember.upsert({
    where: { groupId_userId: { groupId, userId } },
    create: { groupId, userId, organizationId },
    update: { deletedAt: null },
  });
}

export async function dropMember(prisma: PrismaService, { groupId, userId, organizationId }: Member) {
  const member = await prisma.groupMember.findFirst({
    where: { groupId, userId, organizationId, deletedAt: null },
    select: { groupId: true, userId: true },
  });

  if (!member) {
    throw new NotFoundException('Group member not found');
  }

  await prisma.groupMember.update({
    where: { groupId_userId: { groupId, userId } },
    data: { deletedAt: new Date() },
  });
}

export async function putManager(prisma: PrismaService, { groupId, managerId, organizationId }: Manager) {
  await prisma.managerGroup.upsert({
    where: { groupId_managerId: { groupId, managerId } },
    create: { groupId, managerId, organizationId },
    update: { deletedAt: null },
  });
}

export async function dropManager(prisma: PrismaService, { groupId, managerId, organizationId }: Manager) {
  const manager = await prisma.managerGroup.findFirst({
    where: { groupId, managerId, organizationId, deletedAt: null },
    select: { groupId: true, managerId: true },
  });

  if (!manager) {
    throw new NotFoundException('Group manager not found');
  }

  await prisma.managerGroup.update({
    where: { groupId_managerId: { groupId, managerId } },
    data: { deletedAt: new Date() },
  });
}
