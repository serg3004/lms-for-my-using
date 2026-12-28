import type { PrismaService } from '../../database/prisma.service.js';

export type CatalogPosition = { id: string; title: string; code: string };

/** The positions a person can be given, to match the text of an employee window or of an import row. */
export async function activePositions(prisma: Pick<PrismaService, 'position'>, organizationId: string): Promise<CatalogPosition[]> {
  return prisma.position.findMany({ where: { organizationId, status: 'active' }, select: { id: true, title: true, code: true }, orderBy: [{ code: 'asc' }] });
}

/** The position named by `text`: by its title, else by its code; case and outer spaces do not matter. */
export function findPosition(positions: CatalogPosition[], text: string | null | undefined): CatalogPosition | undefined {
  const wanted = text?.trim().toLowerCase();
  if (!wanted) return undefined;
  return positions.find((position) => position.title.trim().toLowerCase() === wanted) ?? positions.find((position) => position.code.trim().toLowerCase() === wanted);
}

/** For a person placed in a department for the first time: the catalog position their position text names. */
export async function typedPositionId(prisma: Pick<PrismaService, 'position' | 'user'>, organizationId: string, userId: string): Promise<string | null> {
  const user = await prisma.user.findFirst({ where: { id: userId, organizationId }, select: { position: true } });
  if (!user?.position) return null;
  return findPosition(await activePositions(prisma, organizationId), user.position)?.id ?? null;
}
