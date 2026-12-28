import type { PrismaService } from '../../database/prisma.service.js';
import { getAncestorIdChain } from './department-tree-queries.js';

/** Stage 28.9: the address, language and time zone of a department («Места»): its own, else the nearest above. */
export async function departmentDefaults(prisma: PrismaService, organizationId: string, departmentId: string | null): Promise<{ locale?: string; timezone?: string; address?: string }> {
  if (!departmentId) return {};
  const chain = await getAncestorIdChain(prisma, departmentId, organizationId);
  const ids = chain.reverse(); // the chain comes root first: the department itself is asked before the ones above
  const rows = await prisma.department.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, language: true, timezone: true, address: true } });
  const ordered = ids.map((id) => rows.find((row) => row.id === id));
  const locale = ordered.find((row) => row?.language)?.language;
  const timezone = ordered.find((row) => row?.timezone)?.timezone;
  const address = ordered.find((row) => row?.address)?.address;
  return { ...(locale ? { locale } : {}), ...(timezone ? { timezone } : {}), ...(address ? { address } : {}) };
}

/** The department as the employee card names it: with the address of the place, when one is known. */
export async function departmentLine(prisma: PrismaService, organizationId: string, department: { id: string; name: string } | undefined): Promise<string | null> {
  if (!department) return null;
  const { address } = await departmentDefaults(prisma, organizationId, department.id);
  return [department.name, address].filter(Boolean).join(' · ');
}
