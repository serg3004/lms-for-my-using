import type { PrismaClient } from '@prisma/client';

/**
 * What the database itself says about its tables. The organization isolation sweep builds its two organizations from
 * this, so a new table is covered the day it is added.
 */
export type Column = { name: string; type: string; udt: string; required: boolean; maxLength: number | null; generated: boolean };
type ForeignKey = { table: string; columns: string[]; ref: string; refColumns: string[] };
export type Schema = {
  columns: Map<string, Column[]>;
  foreignKeys: ForeignKey[];
  enums: Map<string, string[]>;
  /** Unique indexes that do not count the organization: two copies of one organization must differ there. */
  globalUnique: Map<string, string[][]>;
};

export const hasColumn = (schema: Schema, table: string, column: string) =>
  (schema.columns.get(table) ?? []).some((item) => item.name === column);

export const orgTables = (schema: Schema) => [...schema.columns.keys()].filter((table) => hasColumn(schema, table, 'organization_id')).sort();

type ColumnRow = { table_name: string; column_name: string; data_type: string; udt_name: string; is_nullable: string; column_default: string | null; character_maximum_length: number | null; is_generated: string };

async function readColumns(prisma: PrismaClient) {
  const rows = await prisma.$queryRawUnsafe<ColumnRow[]>(`
    select c.table_name, c.column_name, c.data_type, c.udt_name, c.is_nullable, c.column_default, c.character_maximum_length::int, c.is_generated
    from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.table_name not like '\\_%'
    order by c.table_name, c.ordinal_position`);
  const columns = new Map<string, Column[]>();
  for (const row of rows) {
    const list = columns.get(row.table_name) ?? [];
    list.push({ name: row.column_name, type: row.data_type, udt: row.udt_name, required: row.is_nullable === 'NO' && row.column_default === null, maxLength: row.character_maximum_length, generated: row.is_generated === 'ALWAYS' });
    columns.set(row.table_name, list);
  }
  return columns;
}

const namesOf = (table: string, keys: string) => `(select array_agg(a.attname::text order by k.ord) from unnest(${keys}) with ordinality k(n, ord) join pg_attribute a on a.attrelid = ${table} and a.attnum = k.n)`;

export async function readSchema(prisma: PrismaClient): Promise<Schema> {
  const columns = await readColumns(prisma);
  const foreignKeys = await prisma.$queryRawUnsafe<{ tbl: string; cols: string[]; ref: string; refcols: string[] }[]>(`
    select conrelid::regclass::text as tbl, ${namesOf('conrelid', 'conkey')} as cols, confrelid::regclass::text as ref, ${namesOf('confrelid', 'confkey')} as refcols
    from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace`);
  const labels = await prisma.$queryRawUnsafe<{ name: string; labels: string[] }[]>(`
    select t.typname::text as name, array_agg(e.enumlabel::text order by e.enumsortorder) as labels from pg_type t join pg_enum e on e.enumtypid = t.oid group by 1`);
  const unique = await prisma.$queryRawUnsafe<{ tbl: string; cols: string[] }[]>(`
    select i.indrelid::regclass::text as tbl, ${namesOf('i.indrelid', 'i.indkey')} as cols
    from pg_index i join pg_class c on c.oid = i.indrelid where i.indisunique and not i.indisprimary and c.relnamespace = 'public'::regnamespace`);
  const clean = (name: string) => name.replace(/"/g, '');
  const globalUnique = new Map<string, string[][]>();
  for (const index of unique) {
    if (!index.cols || index.cols.includes('organization_id')) continue;
    globalUnique.set(clean(index.tbl), [...(globalUnique.get(clean(index.tbl)) ?? []), index.cols]);
  }
  return {
    columns,
    foreignKeys: foreignKeys.map((key) => ({ table: clean(key.tbl), columns: key.cols, ref: clean(key.ref), refColumns: key.refcols })),
    enums: new Map(labels.map((row) => [row.name, row.labels])),
    globalUnique,
  };
}
