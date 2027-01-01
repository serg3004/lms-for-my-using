import type { PrismaClient } from '@prisma/client';

export type TenantReference = { table: string; columns: string; target: string; rows: number };

/**
 * Plan 28.17 (V9 007): every foreign key between two tables that carry an organization, and how many records point at
 * a record of another one. Reads only. The work is done by the database function of migration
 * `20261231102000_tenant_guard`, which takes the names from the catalogue.
 */
export async function crossTenantReferences(prisma: PrismaClient): Promise<{ checked: number; found: TenantReference[] }> {
  const keys = await prisma.$queryRaw<TenantReference[]>`select table_name as "table", column_names as columns, target_name as target, row_count as rows from cross_tenant_references()`;
  return { checked: keys.length, found: keys.filter((key) => key.rows > 0) };
}
