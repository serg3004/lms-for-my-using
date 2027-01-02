import { randomUUID } from 'node:crypto';

import type { Prisma } from '@prisma/client';

import type { ImportContext, Row } from './org-import-rows.js';
import type { ImportMode } from './org-structure-admin.schemas.js';

type Tx = Prisma.TransactionClient;
type Current = { id: string; userId: string; departmentId: string; isPrimary: boolean };

/** Keeps a single createMany's parameter count well under Postgres's limit regardless of row shape. */
const APPLY_CHUNK_SIZE = 1000;
function chunkRows<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function membershipPlan(tx: Tx, rows: Row[], { organizationId }: ImportContext) {
  const departments = new Map((await tx.department.findMany({ where: { organizationId }, select: { id: true, code: true } })).map(x => [x.code!, x.id]));
  const positions = new Map((await tx.position.findMany({ where: { organizationId }, select: { id: true, code: true } })).map(x => [x.code, x.id]));
  const userIds = [...new Set(rows.map(row => row.userId!))];
  const current: Current[] = await tx.departmentMembership.findMany({ where: { organizationId, userId: { in: userIds }, effectiveTo: null }, select: { id: true, userId: true, departmentId: true, isPrimary: true } });
  return {
    departments,
    positions,
    currentByUserAndDept: new Map(current.map(row => [`${row.userId}:${row.departmentId}`, row])),
    currentPrimaryByUser: new Map(current.filter(row => row.isPrimary).map(row => [row.userId, row])),
    newMemberships: [] as Prisma.DepartmentMembershipCreateManyInput[],
    events: [] as Prisma.OrgStructureEventCreateManyInput[],
  };
}

type Plan = Awaited<ReturnType<typeof membershipPlan>>;

function event({ organizationId, actorId, operationId }: ImportContext, entityId: string, eventType: string, metadata: Prisma.InputJsonValue) {
  return { organizationId, actorId, entityType: 'department_membership', entityId, eventType, operationId, metadata };
}

/** Closes the primary membership the row replaces, as of the day the new one starts. */
async function closePrimary(tx: Tx, row: Row, plan: Plan, context: ImportContext) {
  const priorPrimary = plan.currentPrimaryByUser.get(row.userId!);
  if (!priorPrimary) return;
  const effectiveTo = new Date(row.effectiveFrom || Date.now());
  await tx.departmentMembership.update({ where: { id: priorPrimary.id }, data: { effectiveTo } });
  plan.events.push(event(context, priorPrimary.id, 'department_membership.closed', { source: 'csv_import', reason: 'primary_replaced' }));
}

async function applyRow(tx: Tx, row: Row, mode: ImportMode, plan: Plan, context: ImportContext) {
  const departmentId = plan.departments.get(row.departmentCode!)!;
  const positionId = row.positionCode ? plan.positions.get(row.positionCode) : undefined;
  const existing = plan.currentByUserAndDept.get(`${row.userId}:${departmentId}`);
  if (existing && mode === 'UPSERT') {
    await tx.departmentMembership.update({ where: { id: existing.id }, data: { positionId } });
    return;
  }
  if (row.membershipType === 'PRIMARY') await closePrimary(tx, row, plan, context);
  const id = randomUUID();
  plan.newMemberships.push({ id, organizationId: context.organizationId, userId: row.userId!, departmentId, positionId: row.positionCode ? positionId : null, isPrimary: row.membershipType === 'PRIMARY', effectiveFrom: new Date(row.effectiveFrom || Date.now()) });
  plan.events.push(event(context, id, 'department_membership.created', { source: 'csv_import' }));
}

/**
 * PR 281 perf fix: the original per-row implementation (findFirst + create/update +
 * event-insert, one row at a time) took ~27s to commit a 10,000-row import against real
 * Postgres -- past the plan's own 20s p95 threshold, confirmed by benchmark. Every current
 * membership this import could possibly touch is fetched once up front instead of once per
 * row, and every brand-new membership (the overwhelming majority of a bulk import) is
 * inserted via chunked `createMany` with client-generated ids instead of one `create` each.
 * Only the two genuinely per-row-variable writes -- an existing UPSERT row's positionId, and
 * closing a displaced primary at that row's own effectiveFrom -- stay individual awaits;
 * their events are still batched.
 */
export async function applyMemberships(tx: Tx, rows: Row[], mode: ImportMode, context: ImportContext) {
  const plan = await membershipPlan(tx, rows, context);
  for (const row of rows) await applyRow(tx, row, mode, plan, context);
  for (const batch of chunkRows(plan.newMemberships, APPLY_CHUNK_SIZE)) await tx.departmentMembership.createMany({ data: batch });
  for (const batch of chunkRows(plan.events, APPLY_CHUNK_SIZE)) await tx.orgStructureEvent.createMany({ data: batch });
}
