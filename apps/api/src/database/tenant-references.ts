import type { PrismaClient } from '@prisma/client';

export type TenantReference = { table: string; columns: string; target: string; rows: number };

type Key = { child: string; parent: string; columns: string[]; referenced: string[] };

/**
 * Plan 28.17 (V9 007): every foreign key between two tables that carry an organization, and how many records point at
 * a record of another one. Reads only; the names come from the database catalogue.
 */
export async function crossTenantReferences(prisma: PrismaClient): Promise<{ checked: number; found: TenantReference[] }> {
  const keys = await prisma.$queryRawUnsafe<Key[]>(`
    select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent,
      (select array_agg(a.attname::text order by k.n) from unnest(c.conkey) with ordinality k(attnum, n) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as columns,
      (select array_agg(a.attname::text order by k.n) from unnest(c.confkey) with ordinality k(attnum, n) join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.attnum) as referenced
    from pg_constraint c
    where c.contype = 'f' and c.connamespace = current_schema()::regnamespace
      and exists (select 1 from pg_attribute a where a.attrelid = c.conrelid and a.attname = 'organization_id' and not a.attisdropped)
      and exists (select 1 from pg_attribute a where a.attrelid = c.confrelid and a.attname = 'organization_id' and not a.attisdropped)
    order by 1, 2`);
  const found: TenantReference[] = [];
  for (const key of keys) {
    const on = key.columns.map((column, index) => `c."${column}" = p."${key.referenced[index]}"`).join(' and ');
    const [{ rows }] = await prisma.$queryRawUnsafe<[{ rows: number }]>(`select count(*)::int as rows from ${key.child} c join ${key.parent} p on ${on} where c.organization_id <> p.organization_id`);
    if (rows > 0) found.push({ table: key.child, columns: key.columns.join(', '), target: key.parent, rows });
  }
  return { checked: keys.length, found };
}
