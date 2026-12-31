import { randomUUID } from 'node:crypto';

import type { Prisma, PrismaClient } from '@prisma/client';

import { hasColumn, type Column, type Schema } from './schema.js';

/** Gives every still empty table one row of the organization, so every kind of record has an identifier to try. */
type Db = PrismaClient | Prisma.TransactionClient;

/** Not records of one organization: the account above it, the queue, the one-time codes of a phone sign-in. */
const NOT_FILLED = new Set(['accounts', 'account_identities', 'organizations', 'outbox_events', 'qr_login_requests']);
/** Child tables without their own organization column, filled through their parents. */
const isData = (schema: Schema, table: string) =>
  !NOT_FILLED.has(table) && (hasColumn(schema, table, 'organization_id') || schema.foreignKeys.some((key) => key.table === table && hasColumn(schema, key.ref, 'organization_id')));

async function firstRow(db: Db, schema: Schema, table: string, organizationId: string): Promise<Record<string, unknown> | undefined> {
  const where = table === 'organizations' ? `where id = '${organizationId}'` : hasColumn(schema, table, 'organization_id') ? `where organization_id = '${organizationId}'` : '';
  const rows = await db.$queryRawUnsafe<{ row: Record<string, unknown> }[]>(`select to_jsonb(t) as row from "${table}" t ${where} limit 1`);
  return rows[0]?.row;
}

const numeric = new Set(['integer', 'bigint', 'smallint', 'numeric', 'double precision', 'real']);

function valueFor(schema: Schema, column: Column): unknown {
  if (column.type === 'uuid') return randomUUID();
  if (column.type === 'ARRAY') return [];
  if (column.type === 'USER-DEFINED') return schema.enums.get(column.udt)?.[0];
  if (numeric.has(column.type)) return 1;
  if (column.type === 'boolean') return false;
  if (column.type.startsWith('timestamp') || column.type === 'date') return new Date().toISOString();
  if (column.type === 'json' || column.type === 'jsonb') return {};
  return `sweep-${randomUUID()}`.slice(0, column.maxLength ?? 60);
}

/** Contents the application reads, which a column type cannot describe. */
const CONTENT: Record<string, Record<string, unknown>> = {
  checklist_templates: { payload: { items: [], groups: [], scoringMode: 'sum_points', passThreshold: 80, scaleLevels: null, requiresReview: false, contextFields: null, defaultLocationCapturePolicy: 'off', preSessionVisibility: 'full', allowFinishIncomplete: false, forbidGalleryPhotos: false } },
};
/** Columns a check constraint wants to differ from their neighbour: the second user instead of the first. */
const SECOND_USER: Record<string, string> = { reporting_lines: 'manager_id' };

/** A reference the database does not enforce (`longread_id` without a foreign key) still points at a real record. */
async function namedBy(db: Db, schema: Schema, column: Column, organizationId: string, seen: Set<string>) {
  if (column.type !== 'uuid' || column.name === 'organization_id' || !column.name.endsWith('_id')) return undefined;
  const table = `${column.name.slice(0, -3)}s`;
  if (!schema.columns.has(table) || !hasColumn(schema, table, 'organization_id')) return undefined;
  if (!(await firstRow(db, schema, table, organizationId)) && !seen.has(table)) await fillTable(db, schema, table, organizationId, seen);
  return (await firstRow(db, schema, table, organizationId))?.['id'];
}

async function rowFor(db: Db, schema: Schema, table: string, organizationId: string, seen: Set<string>) {
  const row: Record<string, unknown> = {};
  for (const key of schema.foreignKeys.filter((item) => item.table === table && item.ref !== table)) {
    let parent = await firstRow(db, schema, key.ref, organizationId);
    if (!parent && isData(schema, key.ref) && !seen.has(key.ref)) {
      await fillTable(db, schema, key.ref, organizationId, seen);
      parent = await firstRow(db, schema, key.ref, organizationId);
    }
    if (parent) key.columns.forEach((column, index) => { row[column] = parent[key.refColumns[index]!]; });
  }
  for (const column of schema.columns.get(table)!) {
    if (column.generated || column.name in row) continue;
    const named = await namedBy(db, schema, column, organizationId, seen);
    if (named) { row[column.name] = named; continue; }
    if (column.name === 'organization_id') row[column.name] = organizationId;
    else if (column.required || column.name === 'id') row[column.name] = valueFor(schema, column);
  }
  const other = SECOND_USER[table];
  if (other) {
    const users = await db.$queryRawUnsafe<{ id: string }[]>(`select id::text as id from users where organization_id = '${organizationId}' order by id offset 1 limit 1`);
    row[other] = users[0]?.id;
  }
  return { ...row, ...CONTENT[table] };
}

export async function insertRow(db: Db, table: string, row: Record<string, unknown>) {
  const names = Object.keys(row).map((name) => `"${name}"`).join(', ');
  await db.$executeRawUnsafe(`insert into "${table}" (${names}) select ${names} from jsonb_populate_record(null::"${table}", $1::jsonb)`, JSON.stringify(row));
}

async function fillTable(db: Db, schema: Schema, table: string, organizationId: string, seen: Set<string>) {
  if (seen.has(table)) return;
  seen.add(table);
  if (await firstRow(db, schema, table, organizationId)) return;
  await insertRow(db, table, await rowFor(db, schema, table, organizationId, seen));
}

/** Tables that stayed empty are returned with the reason, and the sweep fails on them. */
export async function fillEmptyTables(prisma: PrismaClient, schema: Schema, organizationId: string): Promise<string[]> {
  const failed: string[] = [];
  for (const table of [...schema.columns.keys()].filter((name) => isData(schema, name)).sort()) {
    try {
      await prisma.$transaction((db) => fillTable(db, schema, table, organizationId, new Set()), { timeout: 30_000 });
    } catch (error) {
      failed.push(`${table}: ${error instanceof Error ? error.message.split('\n').slice(-3).join(' ') : String(error)}`);
    }
  }
  return failed;
}
