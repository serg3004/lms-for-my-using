import type { Prisma } from '@prisma/client';

import { recordOrgStructureEvent } from '../departments/public.js';
import { CLEAR, ROOT, type ImportContext, type Row } from './org-import-rows.js';
import type { ImportMode } from './org-structure-admin.schemas.js';

type Tx = Prisma.TransactionClient;
type Codes = { organizationId: string; byCode: Map<string, string>; types: Map<string, string> };

async function createMissing(tx: Tx, rows: Row[], { organizationId, byCode, types }: Codes) {
  for (const row of rows) {
    if (byCode.has(row.code!)) continue;
    const created = await tx.department.create({ data: { organizationId, code: row.code!, name: row.name!, sortOrder: row.sortOrder ? Number(row.sortOrder) : 0, departmentTypeId: row.typeCode ? types.get(row.typeCode) : null, directManagerMode: (row.directManagerMode || 'LOCAL') as never, functionalManagerMode: (row.functionalManagerMode || 'LOCAL') as never } });
    byCode.set(row.code!, created.id);
  }
}

function connectTo(id: string | undefined, organizationId: string) {
  return { connect: { id_organizationId: { id: id!, organizationId } } };
}

function parentChange(row: Row, { organizationId, byCode }: Codes) {
  if (row.parentCode === ROOT) return { disconnect: true };
  return row.parentCode ? connectTo(byCode.get(row.parentCode), organizationId) : undefined;
}

function typeChange(row: Row, { organizationId, types }: Codes) {
  if (row.typeCode === CLEAR) return { disconnect: true };
  return row.typeCode ? connectTo(types.get(row.typeCode), organizationId) : undefined;
}

/** What the row changes: an empty cell keeps the current value; only an upsert changes more than the parent. */
function departmentChanges(row: Row, mode: ImportMode, codes: Codes): Prisma.DepartmentUpdateInput {
  const data: Prisma.DepartmentUpdateInput = { parent: parentChange(row, codes) };
  if (mode !== 'UPSERT') return data;
  return {
    ...data,
    name: row.name || undefined,
    sortOrder: row.sortOrder ? Number(row.sortOrder) : undefined,
    departmentType: typeChange(row, codes),
    directManagerMode: (row.directManagerMode || undefined) as never,
    functionalManagerMode: (row.functionalManagerMode || undefined) as never,
  };
}

async function replaceManagers(tx: Tx, row: Row, { organizationId, departmentId }: { organizationId: string; departmentId: string }) {
  for (const [field, type] of [['directManagerUserIds', 'DIRECT'], ['functionalManagerUserIds', 'FUNCTIONAL']] as const) {
    if (!row[field]) continue;
    await tx.departmentManager.updateMany({ where: { organizationId, departmentId, type, effectiveTo: null }, data: { effectiveTo: new Date() } });
    if (row[field] === CLEAR) continue;
    const ids = row[field]!.split(';').filter(Boolean);
    for (const [index, userId] of ids.entries()) await tx.departmentManager.create({ data: { organizationId, departmentId, userId, type, isPrimary: index === 0 } });
  }
}

export async function applyDepartments(tx: Tx, rows: Row[], mode: ImportMode, { organizationId, actorId, operationId }: ImportContext) {
  const types = new Map((await tx.departmentType.findMany({ where: { organizationId }, select: { id: true, code: true } })).map(x => [x.code, x.id]));
  const byCode = new Map((await tx.department.findMany({ where: { organizationId, code: { not: null } }, select: { id: true, code: true } })).map(x => [x.code!, x.id]));
  const codes = { organizationId, byCode, types };
  await createMissing(tx, rows, codes);
  for (const row of rows) {
    const id = byCode.get(row.code!)!;
    const existsBefore = await tx.orgStructureEvent.findFirst({ where: { organizationId, entityId: id, eventType: 'department.created' }, select: { id: true } });
    await tx.department.update({ where: { id }, data: departmentChanges(row, mode, codes) });
    await replaceManagers(tx, row, { organizationId, departmentId: id });
    await recordOrgStructureEvent(tx, { organizationId, actorId, entityType: 'department', entityId: id, eventType: existsBefore ? 'department.updated' : 'department.created', operationId, metadata: { source: 'csv_import', code: row.code } });
  }
}
