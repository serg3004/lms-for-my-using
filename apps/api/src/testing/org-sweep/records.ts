import type { PrismaClient } from '@prisma/client';

import { tablesOfParam } from './identifiers.js';
import type { Route } from './routes.js';
import { orgTables, type Schema } from './schema.js';

/** Which records stand in the parameters of an address. */
type Row = Record<string, unknown>;
export type Rows = Map<string, Row[]>;

/** Parameters that are words, not identifiers of records. */
const LITERALS: Record<string, string> = { type: 'course', page: 'login', dataset: 'users', point: 'start', number: '1' };
const NOBODY = '00000000-0000-4000-8000-000000000000';

export async function readRecords(prisma: PrismaClient, schema: Schema, organizationId: string): Promise<Rows> {
  const rows: Rows = new Map([['organizations', [{ id: organizationId }]]]);
  for (const table of orgTables(schema).filter((name) => schema.columns.get(name)!.some((column) => column.name === 'id'))) {
    const alive = schema.columns.get(table)!.some((column) => column.name === 'deleted_at') ? 'and deleted_at is null' : '';
    const found = await prisma.$queryRawUnsafe<{ row: Row }[]>(`select to_jsonb(t) as row from "${table}" t where organization_id = '${organizationId}' ${alive}`);
    if (found.length) rows.set(table, found.map((item) => item.row));
  }
  return rows;
}

/** The same organization, seen by one person: their own records stand first, and they are not their own target. */
export function seenBy(rows: Rows, userId: string, order: (id: string) => string): Rows {
  const rank = (row: Row) => `${row['user_id'] === userId ? 0 : 1} ${order(String(row['id']))}`;
  return new Map([...rows].map(([table, list]) => [table, list.filter((row) => row['id'] !== userId).sort((a, b) => rank(a).localeCompare(rank(b)))]));
}

/** A record that the records already chosen point at (the course of the chosen lesson), else the nth of its kind. */
function choose(list: Row[], chosen: Row[], nth: number): Row | undefined {
  for (const child of chosen) {
    const values = new Set(Object.values(child));
    const parent = list.find((row) => values.has(row['id']));
    if (parent) return parent;
  }
  return list[Math.min(nth, list.length - 1)];
}

/** One choice per parameter, child first; a parameter that may name several kinds of record gives several choices. */
export function paramChoices(route: Route, rows: Rows, userId: string, nth: number): Map<string, string>[] {
  const tables = route.params.map((name) => ({ name, tables: tablesOfParam(route.path, name, (table) => rows.has(table) && rows.get(table)!.length > 0) }));
  const widest = Math.max(1, ...tables.map((item) => item.tables.length));
  return Array.from({ length: widest }, (_, variant) => {
    const chosen: Row[] = [];
    const params = new Map<string, string>();
    for (const item of [...tables].reverse()) {
      const table = item.tables[variant % Math.max(item.tables.length, 1)];
      const record = table ? choose(rows.get(table)!, chosen, nth) : undefined;
      if (record) chosen.push(record);
      const word = item.name === 'key' ? (rows.get('user_field_definitions')?.[0]?.['key'] as string | undefined) : LITERALS[item.name];
      params.set(item.name, word ?? (record?.['id'] as string | undefined) ?? (item.name === 'userId' ? userId : NOBODY));
    }
    return params;
  });
}
