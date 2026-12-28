import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service.js';
import { activePositions, cancelOtherPositionCourses, findPosition, settlePeople, type CatalogPosition } from '../assignment-rules/public.js';
import { hashPassword } from '../auth/public.js';
import { departmentDefaults } from '../departments/public.js';
import type { CreateUserRequestInput } from './users.schemas.js';

/** Stage 28.9: the place of a person — the department, the role and the position of the catalog. */

export async function assignablePosition(prisma: PrismaService, organizationId: string, positionId: string): Promise<CatalogPosition> {
  const position = await prisma.position.findFirst({ where: { id: positionId, organizationId }, select: { id: true, title: true, code: true, status: true } });
  if (!position) throw new NotFoundException('Position not found');
  if (position.status !== 'active') throw new ConflictException('Cannot assign an archived position');
  return position;
}

type Placed = { id: string; departmentId: string; positionId: string | null } | null;
type Asked = { positionId?: string | null | undefined; title?: string | undefined };

async function chosenPosition(prisma: PrismaService, organizationId: string, placed: Placed, asked: Asked): Promise<CatalogPosition | undefined> {
  if (asked.positionId === null) return undefined;
  if (asked.positionId === undefined) return findPosition(await activePositions(prisma, organizationId), asked.title);
  // The position already held may have been archived since: saving the window must still work.
  if (asked.positionId !== placed?.positionId) return assignablePosition(prisma, organizationId, asked.positionId);
  return (await prisma.position.findFirst({ where: { id: asked.positionId, organizationId }, select: { id: true, title: true, code: true } })) ?? undefined;
}

/**
 * What a saved employee window changes about the position: the text kept on the person (`null` clears it) and, when the
 * person has a department, the catalog position of that place.
 */
export async function positionChange(prisma: PrismaService, organizationId: string, userId: string, stored: string | null, asked: Asked) {
  const retyped = asked.title !== undefined && asked.title !== (stored ?? '');
  if (asked.positionId === undefined && !retyped) return {};
  const placed = await prisma.departmentMembership.findFirst({
    where: { organizationId, userId, isPrimary: true, effectiveTo: null },
    select: { id: true, departmentId: true, positionId: true },
  });
  const chosen = await chosenPosition(prisma, organizationId, placed, asked);
  const title = chosen ? chosen.title : asked.positionId === null ? null : undefined;
  const positionId = chosen?.id ?? null;
  const moveTo = placed && placed.positionId !== positionId ? { membershipId: placed.id, departmentId: placed.departmentId, positionId } : undefined;
  return { ...(title !== undefined ? { title } : {}), ...(moveTo ? { moveTo } : {}) };
}

/** A new position is a new row of the person's history, in the same department. */
export async function movePosition(tx: Prisma.TransactionClient, organizationId: string, userId: string, to: { membershipId: string; departmentId: string; positionId: string | null }) {
  const now = new Date();
  await tx.departmentMembership.update({ where: { id: to.membershipId }, data: { effectiveTo: now } });
  await tx.departmentMembership.create({
    data: { organizationId, userId, departmentId: to.departmentId, isPrimary: true, effectiveFrom: now, positionId: to.positionId },
  });
}

/** The window shows the strongest role a person holds: saving it untouched keeps the other roles too. */
export async function rolesDiffer(prisma: PrismaService, organizationId: string, userId: string, role: string | null) {
  const held = (await prisma.membership.findMany({ where: { organizationId, userId }, select: { role: true } })).map((membership) => membership.role as string);
  if (role === null) return held.length > 0;
  return ['admin', 'manager', 'instructor', 'mentor', 'learner'].find((name) => held.includes(name)) !== role;
}

type NewPlace = {
  organizationId: string;
  userIds: string[];
  departmentId: string | null;
  role: CreateUserRequestInput['role'];
  actorId: string | null;
  positionId?: string | null | undefined;
};

export async function placeNewUsers(tx: Prisma.TransactionClient, { organizationId, userIds, departmentId, role, actorId, positionId }: NewPlace) {
  if (role) {
    await tx.membership.createMany({ data: userIds.map((userId) => ({ organizationId, userId, role, assignedBy: actorId })) });
  }
  if (departmentId) {
    await tx.departmentMembership.createMany({ data: userIds.map((userId) => ({ organizationId, userId, departmentId, isPrimary: true, ...(positionId ? { positionId } : {}) })) });
  }
}

type PlacedRow = {
  data: { position?: string | undefined; locale?: string | undefined; timezone?: string | undefined } | null;
  departmentId?: string | null;
  positionId?: string;
  report: { errors: unknown[]; note?: 'position_unknown' | 'position_without_department' };
};

function givePosition(row: PlacedRow, positions: CatalogPosition[], departmentId: string | null) {
  const position = findPosition(positions, row.data!.position);
  if (!position) {
    row.report.note = 'position_unknown';
    return;
  }
  row.data!.position = position.title;
  if (departmentId) row.positionId = position.id;
  else row.report.note = 'position_without_department';
}

/** A row of the import gets the catalog position it names and the language and time zone of its department. */
export async function completeImportRows(prisma: PrismaService, organizationId: string, rows: PlacedRow[], batchDepartmentId: string | null) {
  const valid = rows.filter((row) => row.data && row.report.errors.length === 0);
  const positions = valid.some((row) => row.data!.position) ? await activePositions(prisma, organizationId) : [];
  const defaults = new Map<string | null, { locale?: string; timezone?: string }>();
  for (const row of valid) {
    const departmentId = row.departmentId ?? batchDepartmentId;
    if (!defaults.has(departmentId)) defaults.set(departmentId, await departmentDefaults(prisma, organizationId, departmentId));
    row.data!.locale ??= defaults.get(departmentId)!.locale;
    row.data!.timezone ??= defaults.get(departmentId)!.timezone;
    if (row.data!.position) givePosition(row, positions, departmentId);
  }
}

type Updated = { before: string; after: string | undefined; moveTo: { positionId: string | null } | undefined; rolesChanged: boolean; fieldsChanged: boolean };

/** Groups, position courses and rules follow a change of position, role, state or a custom field (the hire date). */
export async function settleAfterUpdate(prisma: PrismaService, organizationId: string, userId: string, { before, after, moveTo, rolesChanged, fieldsChanged }: Updated) {
  const statusChanges = after !== undefined && after !== before;
  if (!moveTo && !rolesChanged && !statusChanges && !fieldsChanged) return;
  if (moveTo?.positionId === null) await cancelOtherPositionCourses(prisma, organizationId, userId, null);
  await settlePeople(prisma, organizationId, [userId], before === 'invited' && after === 'active' ? 'join' : 'move');
}

/** A batch of new people with their role and department, returned in the order it was given. */
export async function createPlaced<S extends Prisma.UserSelect & { id: true }>(
  prisma: PrismaService,
  usersData: Prisma.UserCreateArgs['data'][],
  place: Omit<NewPlace, 'userIds'>,
  select: S,
) {
  return prisma.$transaction(async (tx) => {
    const ids: string[] = [];
    for (const data of usersData) ids.push((await tx.user.create({ data, select: { id: true } })).id);
    await placeNewUsers(tx, { ...place, userIds: ids });
    const created = (await tx.user.findMany({ where: { id: { in: ids }, organizationId: place.organizationId }, select })) as unknown as Array<Prisma.UserGetPayload<{ select: S }> & { id: string }>;
    const order = new Map(ids.map((id, index) => [id, index]));
    return created.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  });
}

/** The rows of a plain import as people to create: the password of each row becomes its hash. */
export function importedUsers<T extends { password?: string | undefined }>(rows: Array<{ data: T | null }>, organizationId: string) {
  return Promise.all(rows.map(async (row) => {
    const { password, ...userData } = row.data!;
    return { ...userData, organizationId, passwordHash: await hashPassword(password!) };
  }));
}
