import { randomUUID } from 'node:crypto';

import type { Prisma, PrismaClient } from '@prisma/client';

import { insertRow } from './fill.js';
import { hasColumn, orgTables, type Schema } from './schema.js';
import { crossTenantReferences } from '../../database/tenant-references.js';

/**
 * Two organizations for the sweep: the «victim» is the demo organization, the «attacker» its exact twin with other
 * identifiers. Every text of the victim then gets a mark, so any answer or record that carries it gives a leak away.
 */
export const MARK = 'zqvictim';

type Row = Record<string, unknown>;
export type Organizations = { victim: string; attacker: string; twins: Map<string, string>; victimIds: Set<string> };

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const childKeys = (schema: Schema) => schema.foreignKeys.filter((key) => !hasColumn(schema, key.table, 'organization_id') && hasColumn(schema, key.ref, 'organization_id'));
const childTables = (schema: Schema) => [...new Set(childKeys(schema).map((key) => key.table))].filter((table) => table !== 'organizations').sort();

/** The records of one table whose column names the given record. */
async function rows(prisma: PrismaClient, table: string, column: string, value: string): Promise<Row[]> {
  return (await prisma.$queryRaw<{ row: Row }[]>`select row from _sweep_rows(${table}, ${column}, ${value}::uuid, false, null) as row`).map((item) => item.row);
}

/** The records of a table without an organization of its own, found through its parents. */
async function childRows(prisma: PrismaClient, schema: Schema, table: string, organizationId: string): Promise<Row[]> {
  const keys = childKeys(schema).filter((key) => key.table === table);
  const [own, refs, referenced] = [keys.map((key) => key.columns[0]!), keys.map((key) => key.ref), keys.map((key) => key.refColumns[0]!)];
  return (await prisma.$queryRaw<{ row: Row }[]>`select row from _sweep_children(${table}, ${own}, ${refs}, ${referenced}, ${organizationId}::uuid) as row`).map((item) => item.row);
}

/** Every record of one organization, table by table, the account above it included. */
async function readOrganization(prisma: PrismaClient, schema: Schema, organizationId: string) {
  const all = new Map<string, Row[]>();
  const [organization] = await rows(prisma, 'organizations', 'id', organizationId);
  all.set('organizations', [organization!]);
  const account = organization!['account_id'] as string;
  all.set('accounts', await rows(prisma, 'accounts', 'id', account));
  all.set('account_identities', await rows(prisma, 'account_identities', 'account_id', account));
  for (const table of orgTables(schema)) all.set(table, await rows(prisma, table, 'organization_id', organizationId));
  for (const table of childTables(schema)) all.set(table, await childRows(prisma, schema, table, organizationId));
  return all;
}

/** Text columns that are unique over the whole database (a slug, a link key) get a suffix in the twin. */
function distinct(schema: Schema, table: string, row: Row, suffix: string) {
  const columns = schema.columns.get(table)!;
  const isText = (name: string) => ['text', 'character varying'].includes(columns.find((column) => column.name === name)?.type ?? '');
  const copy = { ...row };
  for (const index of schema.globalUnique.get(table) ?? []) {
    if (!index.every(isText)) continue;
    for (const name of index) if (typeof copy[name] === 'string') copy[name] = `${copy[name] as string}${suffix}`;
  }
  return copy;
}

async function unrestricted(prisma: PrismaClient, work: (db: Prisma.TransactionClient) => Promise<void>) {
  await prisma.$transaction(async (db) => {
    // The copy is inserted table by table in no particular order.
    await db.$executeRaw`set local session_replication_role = replica`;
    await work(db);
  }, { timeout: 300_000, maxWait: 30_000 });
}

export async function copyOrganization(prisma: PrismaClient, schema: Schema, victim: string, suffix = '-t'): Promise<Organizations> {
  const source = await readOrganization(prisma, schema, victim);
  const twins = new Map<string, string>();
  for (const list of source.values()) for (const row of list) {
    if (typeof row['id'] === 'string' && new RegExp(`^${UUID.source}$`).test(row['id'])) twins.set(row['id'], randomUUID());
  }
  // An identifier that only a unique key knows about must differ in the twin too.
  for (const [table, list] of source) {
    const unique = (schema.globalUnique.get(table) ?? []).flat();
    for (const row of list) for (const name of unique) {
      const value = row[name];
      if (name !== 'organization_id' && typeof value === 'string' && new RegExp(`^${UUID.source}$`).test(value) && !twins.has(value)) twins.set(value, randomUUID());
    }
  }
  const remap = (row: Row) => JSON.parse(JSON.stringify(row).replace(UUID, (id) => twins.get(id) ?? id)) as Row;
  await unrestricted(prisma, async (db) => {
    for (const [table, list] of source) {
      const generated = schema.columns.get(table)!.filter((column) => column.generated).map((column) => column.name);
      for (const row of list) {
        const twin = distinct(schema, table, remap(row), suffix);
        for (const name of generated) delete twin[name];
        await insertRow(db, table, twin);
      }
    }
  });
  return { victim, attacker: twins.get(victim)!, twins, victimIds: new Set(twins.keys()) };
}

/** Columns whose words the sweep may change: free text, not the codes that rules of the database or of the app read. */
function markable(schema: Schema, table: string) {
  const locked = new Set([...(schema.globalUnique.get(table) ?? []).flat(), ...schema.foreignKeys.filter((key) => key.table === table).flatMap((key) => key.columns)]);
  return schema.columns.get(table)!.filter((column) => !column.generated && !locked.has(column.name)
    && /(name|title|description|summary|text|comment|body|question|answer|label|note|message|email)/.test(column.name)
    && !/(type|kind|status|key|mime|path|url|hash|mode|locale|slug)/.test(column.name)
    && (column.type === 'text' || (column.type === 'character varying' && (column.maxLength ?? 0) >= 40)));
}

export async function markVictim(prisma: PrismaClient, schema: Schema, organizationId: string): Promise<string[]> {
  const unmarked: string[] = [];
  for (const table of ['organizations', ...orgTables(schema)]) {
    for (const column of markable(schema, table)) {
      const owner = table === 'organizations' ? 'id' : 'organization_id';
      // The mark goes first, so a shortened excerpt still carries it.
      await prisma.$executeRaw`select _sweep_mark(${table}, ${column.name}, ${owner}, ${organizationId}::uuid, ${MARK}, ${column.maxLength}::int)`
        .catch(() => unmarked.push(`${table}.${column.name}`));
    }
  }
  return unmarked;
}

/** Records of the database that point at a record of another organization. */
export async function crossOrganizationReferences(prisma: PrismaClient): Promise<string[]> {
  return (await crossTenantReferences(prisma)).found.map((key) => `${key.table}(${key.columns}) -> ${key.target}: ${key.rows}`);
}

/**
 * JSON columns where the caller names the entries themselves (a board, a choice of a scale): an identifier written
 * there is just a label of that record and points at nothing.
 */
const OWN_LABELS: Record<string, (row: Record<string, unknown>) => unknown> = {
  analytics_boards: (row) => ({ ...row, data: null }),
  checklist_answer_sets: (row) => ({ ...row, options: Array.isArray(row['options']) ? row['options'].map((option: object) => ({ ...option, id: null })) : row['options'] }),
};

/** Records of the attacker that hold an identifier or a word of the victim, JSON columns included. */
export async function borrowedByAttacker(prisma: PrismaClient, schema: Schema, pair: Organizations): Promise<string[]> {
  const found: string[] = [];
  for (const table of orgTables(schema).filter((name) => name !== 'audit_logs')) {
    for (const item of await rows(prisma, table, 'organization_id', pair.attacker)) {
      const relabel = OWN_LABELS[table];
      const row = JSON.stringify(relabel ? relabel(item) : item);
      const borrowed = row.includes(MARK) ? MARK : [...row.matchAll(UUID)].map((match) => match[0]).find((id) => pair.victimIds.has(id));
      if (borrowed) found.push(`${table}: ${row.slice(0, 300)}`);
    }
  }
  return found;
}

/** Every write to a record of the victim is noted by the database itself. */
export async function watchVictim(prisma: PrismaClient, schema: Schema, victim: string) {
  await prisma.$executeRaw`create table if not exists _sweep_log (at serial, tbl text, op text)`;
  for (const table of ['organizations', ...orgTables(schema)]) {
    const owner = table === 'organizations' ? 'id' : 'organization_id';
    await prisma.$executeRaw`select _sweep_attach(${table}, ${victim}, ${owner})`;
  }
}

export async function victimWrites(prisma: PrismaClient): Promise<string[]> {
  const list = await prisma.$queryRaw<{ tbl: string; op: string }[]>`delete from _sweep_log returning tbl, op`;
  return [...new Set(list.map((item) => `${item.op} ${item.tbl}`))];
}

export async function removeOrganizations(prisma: PrismaClient, schema: Schema, ids: string[]) {
  await prisma.$executeRaw`drop function if exists _sweep_watch() cascade`;
  await prisma.$executeRaw`drop table if exists _sweep_log`;
  const found = await prisma.$queryRaw<{ id: string }[]>`select account_id::text as id from organizations where id = any(${ids}::uuid[]) and account_id is not null`;
  const accounts = found.map((item) => item.id);
  await unrestricted(prisma, async (db) => {
    for (const table of childTables(schema)) {
      for (const key of childKeys(schema).filter((item) => item.table === table)) {
        await db.$executeRaw`select _sweep_remove_children(${table}, ${key.columns[0]}, ${key.ref}, ${key.refColumns[0]}, ${ids}::uuid[])`;
      }
    }
    for (const table of orgTables(schema)) await db.$executeRaw`select _sweep_remove(${table}, 'organization_id', ${ids}::uuid[])`;
    await db.$executeRaw`select _sweep_remove('organizations', 'id', ${ids}::uuid[])`;
    await db.$executeRaw`select _sweep_remove('account_identities', 'account_id', ${accounts}::uuid[])`;
    await db.$executeRaw`select _sweep_remove('accounts', 'id', ${accounts}::uuid[])`;
  });
}
